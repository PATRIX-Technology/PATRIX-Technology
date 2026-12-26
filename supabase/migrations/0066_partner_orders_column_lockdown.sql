-- ============================================================================
-- 0066_partner_orders_column_lockdown.sql
--
-- partner_orders_self_select (0063) is a ROW-level policy only: it lets a
-- partner select every COLUMN of their own rows, including tenant_id and
-- the raw Stripe object ids. The app layer (getMyPartnerOrdersAction)
-- deliberately never selects tenant_id so a partner can't learn which
-- tenant they referred -- but that was only enforced in application
-- code. A partner querying the table directly via the Supabase client
-- (not through our app) could still read tenant_id/stripe ids straight
-- off the row-level policy. Closes that column-level gap the same way
-- resolve_partner_referral_code (0063) already avoids exposing
-- partners.payout_details during checkout: revoke blanket table select
-- and funnel reads through narrow SECURITY DEFINER functions that
-- return only the columns each audience should see.
-- ============================================================================

revoke select on partner_orders from anon, authenticated;

create or replace function get_my_partner_orders()
returns table (
  id uuid,
  order_type text,
  net_paid_amount_minor integer,
  currency text,
  commission_rate numeric,
  commission_amount_minor integer,
  payout_status text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select o.id, o.order_type, o.net_paid_amount_minor, o.currency, o.commission_rate,
         o.commission_amount_minor, o.payout_status, o.created_at
  from partner_orders o
  where o.partner_id = auth.uid()
  order by o.created_at desc;
$$;

grant execute on function get_my_partner_orders() to authenticated;

-- Owner admin view: full rows, but only when the caller is the platform
-- owner -- returns zero rows rather than raising for a non-owner, which
-- is fine for a read-only listing (nothing to act on either way).
create or replace function get_partner_orders_admin()
returns setof partner_orders
language sql
stable
security definer
set search_path = public
as $$
  select * from partner_orders where is_platform_owner();
$$;

grant execute on function get_partner_orders_admin() to authenticated;
