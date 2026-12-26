-- ---------------------------------------------------------------------------
-- platform_order_ledger: one row per successful payment event (new
-- subscription, renewal, or Single Story purchase), regardless of
-- whether a partner referral was involved. partner_orders (0063) only
-- ever gets a row when a partner referral code was used, so it can't
-- answer "what did Ownly actually earn this month" on its own -- this
-- table is the superset the owner's P&L reads from. Written only by the
-- Stripe webhook (service role, bypasses RLS) right alongside the
-- existing record_partner_order()/accrue_sadaqah() calls; never written
-- to directly by the owner or any client.
--
-- net_paid_amount_minor is exactly what Stripe charged (post any
-- discount, e.g. a Founding Member percentage off) -- so a discounted
-- order already shows up here as lower revenue, not as a separate
-- expense line. commission_amount_minor mirrors the same figure
-- already computed into partner_orders for a referred order, kept here
-- too so the owner's profit math needs only this one table.
-- ---------------------------------------------------------------------------
create table platform_order_ledger (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants (id),
  order_type text not null check (order_type in ('subscription_new', 'subscription_renewal', 'single_story')),
  dedupe_key text not null unique,
  gross_amount_minor integer not null,
  net_paid_amount_minor integer not null,
  currency text not null,
  partner_id uuid references partners (id),
  commission_amount_minor integer,
  created_at timestamptz not null default now()
);

create index platform_order_ledger_created_idx on platform_order_ledger (created_at);

comment on column platform_order_ledger.dedupe_key is
  'Same deterministic key passed to record_partner_order()/accrue_sadaqah() for this same event (e.g. "checkout:<session_id>") -- guards against a double-write if this insert is ever reached twice, though the webhook route''s own stripe_webhook_events idempotency check already prevents that in practice.';
comment on column platform_order_ledger.commission_amount_minor is
  'Null when this order had no partner referral. When set, mirrors the commission_amount_minor already recorded on the matching partner_orders row -- a cost to the owner, not additional revenue.';

alter table platform_order_ledger enable row level security;

create policy platform_order_ledger_owner_select on platform_order_ledger
  for select using (is_platform_owner());
