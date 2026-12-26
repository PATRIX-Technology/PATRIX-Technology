-- 0070_monthly_multicurrency_partner_payouts.sql
--
-- Founder's requested change: payouts move from an ad hoc rolling
-- hold-period model (create a batch any time 21+ days after an order,
-- per currency) to a monthly one -- a batch covers every unbatched
-- order from a fully completed calendar month, and the owner picks ONE
-- payout currency (AED or USD) that ALL of that partner's commission
-- -- regardless of which currency each underlying order was paid in --
-- is converted into and combined, so there's a single total to wire.
--
-- The AED/USD conversion is exact, not an estimate: the UAE dirham has
-- been hard-pegged to the US dollar at 3.6725 AED = 1 USD since 1997
-- (set by the UAE Central Bank), so unlike a floating pair this carries
-- no real exchange-rate risk or spread -- the same rate in perpetuity.
--
-- payout_hold_period_days (0064) is removed entirely -- the "fully
-- completed calendar month" cutoff replaces it, so a separate rolling
-- hold no longer applies (dropped from platform_finance_config and the
-- Finance settings UI in the same commit as this migration).
-- ============================================================================

alter table platform_finance_config drop column if exists payout_hold_period_days;

alter table partner_payout_batches
  add column if not exists source_breakdown_minor jsonb not null default '{}'::jsonb;

comment on column partner_payout_batches.source_breakdown_minor is
  'The original per-currency commission minor amounts BEFORE conversion into this batch''s payout currency -- e.g. {"AED": 2682, "USD": 480} -- kept for audit/bookkeeping even though total_commission_minor is the single combined total actually paid.';

drop function if exists create_partner_payout_batch(uuid, text, integer, integer);

create or replace function create_partner_payout_batch(
  target_partner_id uuid,
  payout_currency text,
  min_payout_minor integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_batch_id uuid;
  total_minor integer := 0;
  earliest date;
  latest date;
  breakdown jsonb := '{}'::jsonb;
  rec record;
  converted integer;
  -- Fixed UAE Central Bank peg -- see module header. Never a live/
  -- floating rate, so no FX table or external rate source is needed.
  aed_per_usd constant numeric := 3.6725;
  -- Only a fully completed calendar month is ever eligible -- an order
  -- from the current (still in progress) month is excluded regardless
  -- of when in the month it landed.
  period_cutoff constant date := date_trunc('month', now())::date;
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  payout_currency := upper(payout_currency);
  if payout_currency not in ('AED', 'USD') then
    raise exception 'Unsupported payout currency: % (must be AED or USD)', payout_currency;
  end if;

  perform 1
  from partner_orders
  where partner_id = target_partner_id
    and payout_status = 'unbatched'
    and created_at < period_cutoff
  for update;

  select min(created_at)::date, max(created_at)::date
  into earliest, latest
  from partner_orders
  where partner_id = target_partner_id
    and payout_status = 'unbatched'
    and created_at < period_cutoff;

  for rec in
    select currency, sum(commission_amount_minor) as minor
    from partner_orders
    where partner_id = target_partner_id
      and payout_status = 'unbatched'
      and created_at < period_cutoff
    group by currency
  loop
    if rec.currency = payout_currency then
      converted := rec.minor;
    elsif rec.currency = 'AED' and payout_currency = 'USD' then
      converted := round(rec.minor / aed_per_usd);
    elsif rec.currency = 'USD' and payout_currency = 'AED' then
      converted := round(rec.minor * aed_per_usd);
    else
      raise exception 'Unsupported order currency: % (only AED/USD orders can be batched)', rec.currency;
    end if;
    total_minor := total_minor + converted;
    breakdown := breakdown || jsonb_build_object(rec.currency, rec.minor);
  end loop;

  if total_minor = 0 then
    raise exception 'No commission is eligible for payout yet in %. Only orders from a fully completed calendar month are included -- check back after this month ends.',
      payout_currency;
  elsif total_minor < min_payout_minor then
    raise exception 'Eligible commission so far is % % -- below the % % minimum payout. Wait for more orders to accrue.',
      to_char(total_minor / 100.0, 'FM999999990.00'), payout_currency,
      to_char(min_payout_minor / 100.0, 'FM999999990.00'), payout_currency;
  end if;

  insert into partner_payout_batches
    (partner_id, currency, period_start, period_end, total_commission_minor, source_breakdown_minor, created_by)
  values
    (target_partner_id, payout_currency, earliest, latest, total_minor, breakdown, auth.uid())
  returning id into new_batch_id;

  update partner_orders
  set payout_status = 'batched', payout_batch_id = new_batch_id
  where partner_id = target_partner_id
    and payout_status = 'unbatched'
    and created_at < period_cutoff;

  return new_batch_id;
end;
$$;

revoke all on function create_partner_payout_batch(uuid, text, integer) from public, anon;
grant execute on function create_partner_payout_batch(uuid, text, integer) to authenticated;
