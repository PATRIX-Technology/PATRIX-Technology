-- Fixes the gap recorded in docs/DECISIONS.md "Go-Live checklist: AI
-- image-generation spend cap mismatch": the live global_spend_cap was at
-- $50/mo (not the $500 the founder actually confirmed), and nothing ever
-- rolled current_period_spend_usd/period_start over month to month, so
-- record_ai_spend()'s kill_switch, once tripped, stayed tripped forever.

update global_spend_cap
set monthly_cap_usd = 500.00, updated_at = now()
where id = '00000000-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------------------
-- reset_spend_period_if_needed: rolls any tenant_spend_caps/global_spend_cap
-- row whose period_start falls in a past calendar month over to the
-- current month -- zeroes current_period_spend_usd, bumps period_start to
-- now(), and clears kill_switch. Called from can_spend() and
-- record_ai_spend() so the rollover happens automatically on the next
-- spend check/attempt after the month turns over, with no cron needed.
-- ---------------------------------------------------------------------------
create or replace function reset_spend_period_if_needed()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update tenant_spend_caps
  set current_period_spend_usd = 0,
      period_start = now(),
      kill_switch = false,
      updated_at = now()
  where date_trunc('month', period_start) < date_trunc('month', now());

  update global_spend_cap
  set current_period_spend_usd = 0,
      period_start = now(),
      kill_switch = false,
      updated_at = now()
  where date_trunc('month', period_start) < date_trunc('month', now());
end;
$$;

-- can_spend now needs a (cheap, idempotent) write for the rollover, so it
-- can no longer be a stable SQL function -- same signature, redefined as
-- plpgsql so existing grants and callers are unaffected.
create or replace function can_spend(target_tenant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform reset_spend_period_if_needed();

  return
    not coalesce((select kill_switch from global_spend_cap limit 1), true)
    and not coalesce((select kill_switch from tenant_spend_caps where tenant_id = target_tenant_id), false);
end;
$$;

-- Preserves the amount<=0 guard migration 0029 added (record_ai_spend
-- was SECURITY DEFINER but briefly callable by client roles, and a
-- negative amount would have permanently defeated the spend cap by
-- making the running total unreachable) -- this replace must never drop
-- it again. grant/revoke are untouched by CREATE OR REPLACE FUNCTION
-- with an unchanged signature, so 0029's service_role-only grant stands.
create or replace function record_ai_spend(
  target_tenant_id uuid,
  target_story_id uuid,
  target_page_id uuid,
  provider_name text,
  amount numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if amount <= 0 then
    raise exception 'record_ai_spend: amount must be positive (got %)', amount;
  end if;

  perform reset_spend_period_if_needed();

  insert into ai_spend_ledger (tenant_id, story_id, page_id, provider, amount_usd)
  values (target_tenant_id, target_story_id, target_page_id, provider_name, amount);

  insert into tenant_spend_caps (tenant_id, current_period_spend_usd)
  values (target_tenant_id, amount)
  on conflict (tenant_id) do update
  set current_period_spend_usd = tenant_spend_caps.current_period_spend_usd + amount,
      updated_at = now();

  update tenant_spend_caps
  set kill_switch = true
  where tenant_id = target_tenant_id and current_period_spend_usd >= monthly_cap_usd;

  update global_spend_cap
  set current_period_spend_usd = current_period_spend_usd + amount, updated_at = now()
  where id = '00000000-0000-0000-0000-000000000001';

  update global_spend_cap
  set kill_switch = true
  where id = '00000000-0000-0000-0000-000000000001' and current_period_spend_usd >= monthly_cap_usd;
end;
$$;
