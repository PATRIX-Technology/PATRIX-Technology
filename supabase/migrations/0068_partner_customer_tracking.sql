-- ============================================================================
-- 0068_partner_customer_tracking.sql
--
-- Lets a partner see each distinct customer they referred (not just a
-- flat list of commission events), including that customer's next
-- subscription renewal date -- without ever revealing which real tenant
-- it is. Groups partner_orders by tenant_id internally (never returned)
-- and labels each group "Customer 1", "Customer 2", ... in the order the
-- partner first referred them. Joins subscriptions (by tenant_id) only
-- to read current_period_end/status/cancel_at_period_end -- same
-- column-limited-RPC pattern as get_my_partner_orders (0066).
-- ============================================================================

create or replace function get_my_partner_customers()
returns table (
  customer_ref text,
  first_order_type text,
  order_count integer,
  lifetime_commission_minor integer,
  currency text,
  subscription_status subscription_status,
  next_renewal_date timestamptz,
  cancel_at_period_end boolean,
  first_referred_at timestamptz,
  latest_order_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with mine as (
    select
      o.tenant_id,
      min(o.created_at) as first_referred_at,
      max(o.created_at) as latest_order_at,
      count(*)::integer as order_count,
      sum(o.commission_amount_minor)::integer as lifetime_commission_minor,
      max(o.currency) as currency,
      (array_agg(o.order_type order by o.created_at asc))[1] as first_order_type
    from partner_orders o
    where o.partner_id = auth.uid()
    group by o.tenant_id
  )
  select
    'Customer ' || row_number() over (order by m.first_referred_at asc) as customer_ref,
    m.first_order_type,
    m.order_count,
    m.lifetime_commission_minor,
    m.currency,
    s.status,
    s.current_period_end,
    s.cancel_at_period_end,
    m.first_referred_at,
    m.latest_order_at
  from mine m
  left join subscriptions s on s.tenant_id = m.tenant_id
  order by m.first_referred_at asc;
$$;

grant execute on function get_my_partner_customers() to authenticated;
