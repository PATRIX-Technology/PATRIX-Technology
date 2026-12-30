-- ============================================================================
-- 0115_offer_countdowns.sql
-- Real, server/DB-persisted 24-hour countdown for two time-boxed pricing
-- offers shown on a family tenant's dashboard home (see
-- src/app/[locale]/(dashboard)/dashboard/page.tsx):
--   'founding_phase'        -- a Founding Member's 40% annual / 10% monthly
--                               rate, once their free story is created.
--   'partner_post_founding' -- a partner-referred tenant's 10% subscription
--                               rate, once the Founding Member cap has closed.
-- started_at/expires_at are set once, server-side, by start_offer_countdown()
-- below (first-write-wins -- an insert conflict just returns the existing
-- row) and never reset by the client, so reloading the page can never
-- extend the window. Keyed by tenant_id (not a literal user_id) to match
-- every other family-side table in this codebase (founding_member_claims,
-- plan_claims) -- a family tenant's signed-in owner is that tenant's one
-- real user in practice.
-- ============================================================================

create table offer_countdowns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  offer_type text not null check (offer_type in ('founding_phase', 'partner_post_founding')),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  claimed_at timestamptz,
  reminder_sent_at timestamptz,
  unique (tenant_id, offer_type)
);

create index offer_countdowns_reminder_due_idx on offer_countdowns (expires_at)
  where claimed_at is null and reminder_sent_at is null;

alter table offer_countdowns enable row level security;

create policy offer_countdowns_tenant_select on offer_countdowns
  for select using (is_tenant_member(tenant_id) or is_platform_owner());

comment on table offer_countdowns is
  'Real, DB-persisted 24h countdowns for the founding_phase and partner_post_founding dashboard pricing offers -- see src/components/dashboard/OfferCountdownBanner.tsx. All writes go through start_offer_countdown()/mark_offer_countdown_claimed() below; no client-facing insert/update policy exists, so a tenant can read but never reset its own clock.';

-- ---------------------------------------------------------------------------
-- start_offer_countdown: first-write-wins. Called the first time the
-- dashboard would show one of these offers to a tenant. Re-calling it for
-- a tenant/offer_type that already has a row is a no-op that just returns
-- the existing (unmodified) row -- that's what makes the 24h window real.
-- ---------------------------------------------------------------------------
create or replace function start_offer_countdown(target_tenant_id uuid, offer_type_in text)
returns offer_countdowns
language plpgsql
security definer
set search_path = public
as $$
declare
  result offer_countdowns;
begin
  if not is_tenant_member(target_tenant_id) then
    raise exception 'Not authorized';
  end if;
  if offer_type_in not in ('founding_phase', 'partner_post_founding') then
    raise exception 'Invalid offer_type';
  end if;

  insert into offer_countdowns (tenant_id, offer_type)
  values (target_tenant_id, offer_type_in)
  on conflict (tenant_id, offer_type) do nothing;

  select * into result from offer_countdowns
  where tenant_id = target_tenant_id and offer_type = offer_type_in;

  return result;
end;
$$;

revoke all on function start_offer_countdown(uuid, text) from public, anon;
grant execute on function start_offer_countdown(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- mark_offer_countdown_claimed: called right after a plan_claims insert
-- for a tenant with an active countdown for that offer_type -- locks the
-- discounted rate in permanently (see resolveDiscountPercent in
-- src/lib/domain/billing.ts, which treats claimed_at is not null as
-- "still eligible" regardless of how much later real Stripe checkout
-- actually goes live). No-op if no row exists yet or it's already claimed.
-- ---------------------------------------------------------------------------
create or replace function mark_offer_countdown_claimed(target_tenant_id uuid, offer_type_in text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_tenant_member(target_tenant_id) then
    raise exception 'Not authorized';
  end if;

  update offer_countdowns
  set claimed_at = now()
  where tenant_id = target_tenant_id
    and offer_type = offer_type_in
    and claimed_at is null;
end;
$$;

revoke all on function mark_offer_countdown_claimed(uuid, text) from public, anon;
grant execute on function mark_offer_countdown_claimed(uuid, text) to authenticated;
