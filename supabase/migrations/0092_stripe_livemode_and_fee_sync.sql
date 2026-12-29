-- ============================================================================
-- 0092_stripe_livemode_and_fee_sync.sql
--
-- Production-readiness pass requested by the founder, done now on
-- sandbox/test-mode data so go-live only needs a Stripe key swap, never
-- a schema rewrite. Three parts:
--
-- 1. livemode isolation: every table the Stripe webhook writes to gets a
--    `livemode boolean` column, set directly from the Stripe Event's own
--    `event.livemode` field (never guessed or derived) in
--    src/app/api/billing/webhook/route.ts. Today every row is test-mode
--    (livemode = false) -- once Production gets real Stripe Live keys,
--    real rows land as livemode = true in the SAME tables, and every
--    financial read (owner-finance.ts's P&L, create_partner_payout_batch
--    below) filters to the deployment's own current mode via
--    isStripeLiveMode() (src/lib/billing/stripe.ts) -- so sandbox test
--    rows can never silently inflate a real Net Profit figure or get
--    batched into a real partner payout, with no manual cleanup step
--    required for correctness (cleanup_demo_records on the Go-Live
--    checklist still removes them for tidiness, but isolation no longer
--    *depends* on that happening first).
--
-- 2. Stripe fee sync: stripe_fee_sync_entries stores one row per Stripe
--    balance transaction (charge, refund, dispute, adjustment -- whatever
--    carries a real `fee`), synced by a new cron route
--    (/api/cron/stripe-fee-sync, same CRON_SECRET pattern as the existing
--    story-worker/retention-sweep crons) via stripe.balanceTransactions.list().
--    stripe_fee_sync_state is a one-row cursor so each run only fetches
--    what's new. owner-finance.ts sums this month's fee_minor (filtered
--    to the deployment's own livemode) as the authoritative "Stripe fees"
--    cost line; the existing manual "Stripe fees & dispute buffer"
--    owner_expenses template line (0072) stays as an editable top-up for
--    anything the sync missed, additive, not a parallel duplicate --
--    its guidance note is updated below to say exactly that.
--
-- 3. Partner payout fee transparency: partner_payout_batches already had
--    transfer_fee_minor (0063) but nothing read it back -- the owner
--    confirms a transfer fee when marking a batch paid, yet neither the
--    owner's own partner admin view nor the partner's own dashboard ever
--    displayed it, so "gross commission, fee deducted, net transferred"
--    was invisible everywhere except directly in Postgres. No schema
--    change needed there (the column already exists) -- just a livemode
--    column for the same isolation reason as above, and the app-layer
--    reads/UI this migration's sibling code changes add.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- livemode columns. Every one of these is written exclusively by the
-- service-role Stripe webhook handler (never by a client), so a plain
-- `not null default false` column with no RLS implications of its own is
-- enough -- the existing row-level policies on each table already decide
-- who can read/write a row at all; this just tags which Stripe mode it
-- came from.
-- ---------------------------------------------------------------------------
alter table platform_order_ledger add column if not exists livemode boolean not null default false;
alter table partner_orders add column if not exists livemode boolean not null default false;
alter table sadaqah_ledger add column if not exists livemode boolean not null default false;
alter table stripe_webhook_events add column if not exists livemode boolean not null default false;
alter table partner_payout_batches add column if not exists livemode boolean not null default false;

create index if not exists platform_order_ledger_livemode_idx on platform_order_ledger (livemode, created_at);
create index if not exists partner_orders_livemode_idx on partner_orders (livemode);

comment on column platform_order_ledger.livemode is
  'Set directly from the Stripe Event.livemode that produced this row -- never guessed. owner-finance.ts filters every P&L read to the deployment''s own current mode (isStripeLiveMode()) so sandbox rows can never inflate a real Net Profit figure once Production switches to Live keys.';
comment on column partner_payout_batches.livemode is
  'Set from isStripeLiveMode() at batch-creation time, not from any individual order -- create_partner_payout_batch below only ever draws unbatched partner_orders matching the SAME mode into one batch, so a batch can never mix test and live commission.';

-- ---------------------------------------------------------------------------
-- record_partner_order / accrue_sadaqah: add an optional livemode_in
-- parameter (default false, matching every row written before this
-- migration) so every existing call site keeps compiling unchanged, and
-- the webhook route's own edits (separate commit) pass the real
-- event.livemode explicitly.
-- ---------------------------------------------------------------------------
create or replace function record_partner_order(
  partner_id_in uuid,
  tenant_id_in uuid,
  order_type_in text,
  dedupe_key_in text,
  gross_amount_minor_in integer,
  net_paid_amount_minor_in integer,
  currency_in text,
  commission_rate_in numeric,
  stripe_payment_intent_id_in text default null,
  stripe_invoice_id_in text default null,
  stripe_subscription_id_in text default null,
  stripe_checkout_session_id_in text default null,
  livemode_in boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  commission_minor integer;
begin
  commission_minor := round(net_paid_amount_minor_in * commission_rate_in);

  insert into partner_orders (
    partner_id, tenant_id, order_type, dedupe_key,
    stripe_payment_intent_id, stripe_invoice_id, stripe_subscription_id, stripe_checkout_session_id,
    gross_amount_minor, net_paid_amount_minor, currency, commission_rate, commission_amount_minor, livemode
  ) values (
    partner_id_in, tenant_id_in, order_type_in, dedupe_key_in,
    stripe_payment_intent_id_in, stripe_invoice_id_in, stripe_subscription_id_in, stripe_checkout_session_id_in,
    gross_amount_minor_in, net_paid_amount_minor_in, currency_in, commission_rate_in, commission_minor, livemode_in
  )
  on conflict (dedupe_key) do nothing
  returning id into new_id;

  return new_id;
end;
$$;

create or replace function accrue_sadaqah(
  dedupe_key_in text,
  source_type_in text,
  tenant_id_in uuid,
  livemode_in boolean default false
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

  insert into sadaqah_ledger (dedupe_key, source_type, tenant_id, amount_minor, currency, livemode)
  values (dedupe_key_in, source_type_in, tenant_id_in, cfg.sadaqah_accrual_minor, cfg.sadaqah_currency, livemode_in)
  on conflict (dedupe_key) do nothing
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function accrue_sadaqah(text, text, uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- create_partner_payout_batch: add target_livemode (default false) and
-- filter every unbatched-order query by it, so a batch can only ever
-- combine orders from one Stripe mode -- never test commission wired
-- into a real payout, or vice versa.
-- ---------------------------------------------------------------------------
drop function if exists create_partner_payout_batch(uuid, text, integer);

create or replace function create_partner_payout_batch(
  target_partner_id uuid,
  payout_currency text,
  min_payout_minor integer,
  target_livemode boolean default false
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
  aed_per_usd constant numeric := 3.6725;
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
    and livemode = target_livemode
  for update;

  select min(created_at)::date, max(created_at)::date
  into earliest, latest
  from partner_orders
  where partner_id = target_partner_id
    and payout_status = 'unbatched'
    and created_at < period_cutoff
    and livemode = target_livemode;

  for rec in
    select currency, sum(commission_amount_minor) as minor
    from partner_orders
    where partner_id = target_partner_id
      and payout_status = 'unbatched'
      and created_at < period_cutoff
      and livemode = target_livemode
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
    (partner_id, currency, period_start, period_end, total_commission_minor, source_breakdown_minor, created_by, livemode)
  values
    (target_partner_id, payout_currency, earliest, latest, total_minor, breakdown, auth.uid(), target_livemode)
  returning id into new_batch_id;

  update partner_orders
  set payout_status = 'batched', payout_batch_id = new_batch_id
  where partner_id = target_partner_id
    and payout_status = 'unbatched'
    and created_at < period_cutoff
    and livemode = target_livemode;

  return new_batch_id;
end;
$$;

revoke all on function create_partner_payout_batch(uuid, text, integer, boolean) from public, anon;
grant execute on function create_partner_payout_batch(uuid, text, integer, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- stripe_fee_sync_entries: one row per Stripe balance transaction ever
-- synced (charge, refund, dispute, adjustment -- whatever Stripe itself
-- attaches a `fee` to). Written only by the service-role sync job
-- (src/lib/billing/stripe-fee-sync.ts); owner-only read, same convention
-- as every other finance table here.
-- ---------------------------------------------------------------------------
create table stripe_fee_sync_entries (
  id uuid primary key default gen_random_uuid(),
  stripe_balance_transaction_id text not null unique,
  type text not null,
  fee_minor integer not null,
  net_minor integer not null,
  gross_minor integer not null,
  currency text not null,
  livemode boolean not null,
  description text,
  stripe_created_at timestamptz not null,
  synced_at timestamptz not null default now()
);

create index stripe_fee_sync_entries_period_idx on stripe_fee_sync_entries (livemode, stripe_created_at);

comment on table stripe_fee_sync_entries is
  'Synced Stripe balance-transaction fee data (processing/dispute/refund fees) -- see src/lib/billing/stripe-fee-sync.ts. owner-finance.ts sums fee_minor for the active month+livemode as the authoritative "Stripe fees" P&L cost line.';

alter table stripe_fee_sync_entries enable row level security;
alter table stripe_fee_sync_entries force row level security;

create policy "platform owner can read stripe fee sync entries" on stripe_fee_sync_entries
  for select using (is_platform_owner());

-- ---------------------------------------------------------------------------
-- stripe_fee_sync_state: singleton cursor so each sync run only asks
-- Stripe for balance transactions created after the last one it saw,
-- same pattern as platform_finance_config's `id boolean primary key
-- default true` singleton.
-- ---------------------------------------------------------------------------
create table stripe_fee_sync_state (
  id boolean primary key default true,
  last_synced_created_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint stripe_fee_sync_state_singleton check (id)
);

insert into stripe_fee_sync_state (id) values (true);

comment on column stripe_fee_sync_state.last_synced_created_at is
  'The newest BalanceTransaction.created timestamp actually seen on the last successful sync run. The next run re-queries from 5 minutes before this (not exactly from it) to tolerate any settling latency on Stripe''s side -- re-syncing the same handful of transactions is a harmless no-op thanks to the unique constraint on stripe_balance_transaction_id.';

alter table stripe_fee_sync_state enable row level security;
alter table stripe_fee_sync_state force row level security;

create policy "platform owner can read stripe fee sync state" on stripe_fee_sync_state
  for select using (is_platform_owner());

-- Service role (the sync job) bypasses RLS entirely, same as every other
-- service-role-only write path in this codebase -- no insert/update
-- policy is granted to anon/authenticated on either new table.

-- ---------------------------------------------------------------------------
-- Guidance note update: now that an automated sync exists, the manual
-- "Stripe fees & dispute buffer" line is a top-up/override, not the
-- primary source -- update its note so the owner isn't left assuming
-- they still need to type the full monthly total by hand.
-- ---------------------------------------------------------------------------
update monthly_expense_templates
set note = 'Auto-synced from Stripe balance transactions once /api/cron/stripe-fee-sync is live (see docs/DECISIONS.md) -- the synced total already appears as its own "Stripe fees (auto-synced)" line in the P&L. Leave this at 0 unless you need to add a manual correction for something the sync missed (e.g. a dispute fee not yet settled); whatever you enter here is ADDED on top of the synced total, never a replacement for it.'
where category = 'Stripe fees & dispute buffer';

-- ---------------------------------------------------------------------------
-- Go-Live checklist additions (see 0075/0076/etc.) -- copy lives in
-- src/messages/*.json keyed by id.
-- ---------------------------------------------------------------------------
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('stripe_livemode_isolation_verified', 'stripe_cutover', 'pending', null),
  ('stripe_fee_sync_confirmed', 'stripe_cutover', 'pending', null),
  ('partner_payout_fee_terms_live', 'final_qa', 'pending', null)
on conflict (id) do nothing;
