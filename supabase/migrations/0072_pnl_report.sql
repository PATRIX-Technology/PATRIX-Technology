-- ---------------------------------------------------------------------------
-- monthly_revenue_entries: manual revenue line, additive to whatever
-- platform_order_ledger (0071) already captured from Stripe. Exists for
-- revenue the webhook never sees -- a manual invoice, a bank transfer,
-- or any month before the ledger existed. Never required; the P&L
-- report's "Total revenue" is ledger + this table, so a month with no
-- manual entries behaves exactly as before.
-- ---------------------------------------------------------------------------
create table monthly_revenue_entries (
  id uuid primary key default gen_random_uuid(),
  month date not null,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null,
  source_label text not null,
  note text,
  created_at timestamptz not null default now()
);

create index monthly_revenue_entries_month_idx on monthly_revenue_entries (month);

comment on table monthly_revenue_entries is
  'Manual revenue fallback/override, additive to platform_order_ledger -- for a real sale Stripe/the webhook never recorded (a manual invoice, a bank transfer, or a month that predates the ledger).';

alter table monthly_revenue_entries enable row level security;

create policy monthly_revenue_entries_owner_all on monthly_revenue_entries
  for all using (is_platform_owner()) with check (is_platform_owner());

-- ---------------------------------------------------------------------------
-- monthly_expense_templates: the owner's recurring monthly cost lines,
-- so the P&L report can pre-fill each month's fixed/variable expenses
-- instead of the owner re-typing the same categories every month. A
-- template never writes to a past month by itself -- applying one for a
-- given month (see apply in owner-finance.ts) inserts a single
-- owner_expenses row for that month+category if one doesn't already
-- exist there, then that row is a normal, independently editable
-- owner_expenses entry (changing the template later never rewrites a
-- month that already has its own row).
-- ---------------------------------------------------------------------------
create table monthly_expense_templates (
  id uuid primary key default gen_random_uuid(),
  category text not null unique,
  default_amount_minor integer not null default 0,
  currency text not null default 'AED',
  is_variable boolean not null default false,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);

comment on column monthly_expense_templates.is_variable is
  'Fixed (false): a recurring cost the owner already knows, e.g. compliance/accounting or infra. Variable (true): usage-dependent and unknown until the month happens, e.g. Stripe fees or ad spend -- defaults to 0 and is meant to be edited once the real figure is known.';

alter table monthly_expense_templates enable row level security;

create policy monthly_expense_templates_owner_all on monthly_expense_templates
  for all using (is_platform_owner()) with check (is_platform_owner());

insert into monthly_expense_templates (category, default_amount_minor, currency, is_variable, note) values
  ('Fixed Compliance & Accounting (SPC + Wio Essential + accounting)', 102000, 'AED', false, null),
  ('Infra & AI (Vercel + Supabase + Gemini API + domain)', 36000, 'AED', false, 'Bundled estimate -- adjust if actual Vercel/Supabase/Gemini/domain spend differs.'),
  ('Claude subscription', 8300, 'AED', false, null),
  ('Paid Ads', 0, 'AED', true, 'Defaults to 0 -- enter actual spend once known for the month.'),
  ('Stripe fees & dispute buffer', 0, 'AED', true, 'Defaults to 0 -- enter the actual Stripe fee total for the month from the Stripe Dashboard.');
