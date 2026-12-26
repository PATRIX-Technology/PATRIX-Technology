-- 0069_clearer_payout_batch_error.sql
--
-- create_partner_payout_batch() (0063, fixed in 0067) raised
-- 'Total unbatched commission (0 minor units) is below the 18400 minor
-- unit minimum payout threshold' on failure -- Stripe minor-unit integers
-- with no currency symbol, and no mention of *why* the total might be 0
-- (the hold period excludes every order younger than hold_period_days,
-- which is the common case right after test/early orders are placed).
-- The owner reported this as simply "I don't understand the warning".
-- Same logic, human-readable error in real currency, and the zero-total
-- case (all orders still in the hold period) gets its own clearer
-- message instead of being lumped in with "below minimum".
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

  if total_minor = 0 then
    raise exception 'No commission is eligible for payout yet in %. Orders only become eligible % days after they''re placed (to allow time for refunds/cancellations) -- check back once that holding period has passed.',
      target_currency, hold_period_days;
  elsif total_minor < min_payout_minor then
    raise exception 'Eligible commission so far is % % -- below the % % minimum payout. Wait for more orders to accrue before creating a batch.',
      to_char(total_minor / 100.0, 'FM999999990.00'), target_currency,
      to_char(min_payout_minor / 100.0, 'FM999999990.00'), target_currency;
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
