-- ============================================================================
-- 0067_fix_create_partner_payout_batch_locking.sql
--
-- create_partner_payout_batch() (0063) combined `for update` with an
-- aggregate query (sum/min/max) in one SELECT -- Postgres rejects that
-- outright ("FOR UPDATE is not allowed with aggregate functions"), so
-- the function raised on every single call. Caught during QA, never
-- shipped working. Fix: lock the eligible rows first with a plain
-- `for update` (no aggregates), then aggregate over them separately.
-- ============================================================================

create or replace function create_partner_payout_batch(
  target_partner_id uuid,
  target_currency text,
  hold_period_days integer,
  min_payout_minor integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_batch_id uuid;
  total_minor integer;
  earliest date;
  latest date;
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  perform 1
  from partner_orders
  where partner_id = target_partner_id
    and currency = target_currency
    and payout_status = 'unbatched'
    and created_at <= now() - make_interval(days => hold_period_days)
  for update;

  select coalesce(sum(commission_amount_minor), 0), min(created_at)::date, max(created_at)::date
  into total_minor, earliest, latest
  from partner_orders
  where partner_id = target_partner_id
    and currency = target_currency
    and payout_status = 'unbatched'
    and created_at <= now() - make_interval(days => hold_period_days);

  if total_minor < min_payout_minor then
    raise exception 'Total unbatched commission (% minor units) is below the % minor unit minimum payout threshold', total_minor, min_payout_minor;
  end if;

  insert into partner_payout_batches (partner_id, currency, period_start, period_end, total_commission_minor, created_by)
  values (target_partner_id, target_currency, earliest, latest, total_minor, auth.uid())
  returning id into new_batch_id;

  update partner_orders
  set payout_status = 'batched', payout_batch_id = new_batch_id
  where partner_id = target_partner_id
    and currency = target_currency
    and payout_status = 'unbatched'
    and created_at <= now() - make_interval(days => hold_period_days);

  return new_batch_id;
end;
$$;
