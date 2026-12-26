-- ============================================================================
-- 0064_owner_finance_sadaqah.sql
-- Owner Portal finance tooling: a real expenses ledger to close the loop
-- between the Phase 1 feasibility model and actuals, a flat-fee Single
-- Story one-time-purchase price record, and the Sadaqah accrual ledger +
-- Zakah estimate config -- both explicitly NON-OPERATING (never counted
-- in P&L, fees, or commission math; exported as separate lines).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- single_story_pricing: singleton, mirrors founding_member_program's
-- shape. Single Story is a one-time purchase (mode: 'payment'), never a
-- `plans` row -- that table's schema (monthly/annual recurring) doesn't
-- fit a flat one-off SKU, and nothing about Single Story's pricing is
-- per-tenant or per-audience the way `plans` rows are.
-- ---------------------------------------------------------------------------
create table single_story_pricing (
  id boolean primary key default true,
  price_minor integer not null default 5500,
  currency text not null default 'AED',
  stripe_price_id text,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint single_story_pricing_singleton check (id)
);

insert into single_story_pricing (id) values (true);

comment on column single_story_pricing.price_minor is
  'AED 55.00 flat, one-time. Never discounted under any coupon/referral/founding rule -- enforced in the checkout route, not just here.';

alter table single_story_pricing enable row level security;

create policy single_story_pricing_select on single_story_pricing
  for select using (true);

create policy single_story_pricing_owner_update on single_story_pricing
  for update using (is_platform_owner()) with check (is_platform_owner());

-- ---------------------------------------------------------------------------
-- platform_finance_config: singleton holding every owner-tunable constant
-- the new finance flows need, so none of it is hardcoded in application
-- code or migrations. Sadaqah/Zakah fields are purely informational
-- config -- see sadaqah_ledger below and the Owner Portal's Zakah
-- estimate, which is computed on read, not stored.
-- ---------------------------------------------------------------------------
create table platform_finance_config (
  id boolean primary key default true,
  sadaqah_accrual_minor integer not null default 100,
  sadaqah_currency text not null default 'AED',
  zakah_percent numeric(5, 4) not null default 0.025,
  zakah_haul_date date,
  payout_hold_period_days integer not null default 21 check (payout_hold_period_days between 14 and 30),
  min_payout_usd_cents integer not null default 5000,
  min_payout_aed_minor integer not null default 18400,
  updated_at timestamptz not null default now(),
  constraint platform_finance_config_singleton check (id)
);

insert into platform_finance_config (id) values (true);

comment on column platform_finance_config.sadaqah_accrual_minor is
  'AED 1.00 (100 minor units) per paid subscription event (new + every renewal) and per Single Story purchase -- see accrue_sadaqah(). Equivalent to the $0.30 / AED 1.10 @ 3.6725 reference figure, rounded to a flat AED 1.00 for simplicity.';
comment on column platform_finance_config.zakah_percent is
  'Informational only -- the Owner Portal computes an annual estimate (this % x net zakatable cash balance as of zakah_haul_date) for awareness, never posted as an actual ledger entry or P&L line.';
comment on column platform_finance_config.payout_hold_period_days is
  'Mirrors the Payout Comparison tab''s 14-30 day hold assumption (Wio/Wise/Payoneer) -- passed into create_partner_payout_batch().';

alter table platform_finance_config enable row level security;

create policy platform_finance_config_select on platform_finance_config
  for select using (true);

create policy platform_finance_config_owner_update on platform_finance_config
  for update using (is_platform_owner()) with check (is_platform_owner());

-- ---------------------------------------------------------------------------
-- owner_expenses: real recurring/one-off costs the owner logs by hand,
-- against the same monthly periods the Phase 1 model projects.
-- ---------------------------------------------------------------------------
create table owner_expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  amount_minor integer not null,
  currency text not null default 'AED',
  expense_month date not null,
  note text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create index owner_expenses_month_idx on owner_expenses (expense_month);

alter table owner_expenses enable row level security;

create policy owner_expenses_owner_all on owner_expenses
  for all using (is_platform_owner()) with check (is_platform_owner());

-- ---------------------------------------------------------------------------
-- sadaqah_ledger: accrual on every paid subscription/single-story event,
-- disbursement logged separately with recipient/reference. Deliberately
-- its own ledger, never summed into net_revenue/commission/fixed-cost
-- totals anywhere -- the Owner Portal export keeps it as a distinct
-- non-operating section.
-- ---------------------------------------------------------------------------
create table sadaqah_ledger (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  source_type text not null check (source_type in ('subscription_new', 'subscription_renewal', 'single_story')),
  tenant_id uuid references tenants (id),
  amount_minor integer not null,
  currency text not null default 'AED',
  status text not null default 'accrued' check (status in ('accrued', 'disbursed')),
  recipient text,
  reference text,
  disbursed_at timestamptz,
  disbursed_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create index sadaqah_ledger_status_idx on sadaqah_ledger (status);

alter table sadaqah_ledger enable row level security;

create policy sadaqah_ledger_owner_all on sadaqah_ledger
  for all using (is_platform_owner()) with check (is_platform_owner());

-- ---------------------------------------------------------------------------
-- accrue_sadaqah: called only from the Stripe webhook handler (service
-- role) on every paid subscription event and Single Story purchase.
-- Idempotent via dedupe_key, same discipline as record_partner_order --
-- a retried webhook delivery never double-accrues.
-- ---------------------------------------------------------------------------
create or replace function accrue_sadaqah(
  dedupe_key_in text,
  source_type_in text,
  tenant_id_in uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  cfg platform_finance_config%rowtype;
begin
  select * into cfg from platform_finance_config where id = true;

  insert into sadaqah_ledger (dedupe_key, source_type, tenant_id, amount_minor, currency)
  values (dedupe_key_in, source_type_in, tenant_id_in, cfg.sadaqah_accrual_minor, cfg.sadaqah_currency)
  on conflict (dedupe_key) do nothing
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function accrue_sadaqah(text, text, uuid) from public, anon, authenticated;
-- Service-role only, same reasoning as record_partner_order above.

create or replace function disburse_sadaqah(
  ledger_ids uuid[],
  recipient_in text,
  reference_in text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_count integer;
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  update sadaqah_ledger
  set status = 'disbursed', recipient = recipient_in, reference = reference_in,
      disbursed_at = now(), disbursed_by = auth.uid()
  where id = any(ledger_ids) and status = 'accrued';

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function disburse_sadaqah(uuid[], text, text) from public, anon;
grant execute on function disburse_sadaqah(uuid[], text, text) to authenticated;
