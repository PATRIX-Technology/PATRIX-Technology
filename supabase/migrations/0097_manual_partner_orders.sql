-- ============================================================================
-- 0097_manual_partner_orders.sql
-- Owner-only entry point for crediting a partner's commission on a
-- direct-contract nursery order that never went through Stripe checkout
-- at all -- e.g. a nursery signed on paper/invoice outside the app, with
-- a colleague acting as the introducing partner. record_partner_order()
-- (0063) is reserved for the Stripe webhook (service role only, see its
-- own revoke/grant); this is a separate, owner-gated function so the
-- webhook's path stays untouched.
--
-- Commission rates are the same locked 12%/6% split as 0063 (new or
-- Single-Story vs. renewal), computed here rather than trusted from the
-- caller -- a stale/compromised client can never pass an arbitrary rate.
-- single_story is intentionally not offered here: a direct-contract deal
-- is a nursery subscription, never a per-story purchase.
-- ============================================================================

create or replace function record_manual_partner_order(
  partner_id_in uuid,
  tenant_id_in uuid,
  order_type_in text,
  gross_amount_minor_in integer,
  currency_in text,
  livemode_in boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  commission_rate_calc numeric(5, 4);
  commission_minor integer;
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  if order_type_in not in ('subscription_new', 'subscription_renewal') then
    raise exception 'Manual partner orders only support subscription_new or subscription_renewal';
  end if;

  if gross_amount_minor_in <= 0 then
    raise exception 'Amount must be positive';
  end if;

  if not exists (select 1 from partners where id = partner_id_in) then
    raise exception 'Partner not found';
  end if;

  if not exists (select 1 from tenants where id = tenant_id_in and tenant_type = 'nursery') then
    raise exception 'Tenant not found or not a nursery';
  end if;

  commission_rate_calc := case order_type_in
    when 'subscription_new' then 0.12
    else 0.06
  end;
  commission_minor := round(gross_amount_minor_in * commission_rate_calc);

  insert into partner_orders (
    partner_id, tenant_id, order_type, dedupe_key,
    gross_amount_minor, net_paid_amount_minor, currency, commission_rate, commission_amount_minor, livemode
  ) values (
    partner_id_in, tenant_id_in, order_type_in, 'manual:' || gen_random_uuid()::text,
    gross_amount_minor_in, gross_amount_minor_in, upper(btrim(currency_in)), commission_rate_calc, commission_minor, livemode_in
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function record_manual_partner_order(uuid, uuid, text, integer, text, boolean) from public, anon;
grant execute on function record_manual_partner_order(uuid, uuid, text, integer, text, boolean) to authenticated;
