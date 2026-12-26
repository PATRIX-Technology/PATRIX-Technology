-- Two fixes from the founder's audit request:
--
-- 1. The "Fixed Compliance & Accounting" monthly_expense_templates row
--    (0072) was AED 1,020/mo, a bundled guess. docs/en/budget.md's own
--    annual estimates for the same two components -- business licence
--    renewal (AED 7,000/yr) and bookkeeping/VAT/Corporate-Tax filing
--    (AED 9,000/yr) -- amortize to AED 16,000/yr = AED 1,333.33/mo, about
--    23% more. Updated to that figure with a note explaining the
--    breakdown and its own limits (still doesn't separately price Wio
--    Essential's own account fees, bundled into the same category name).
--    Only updates the template's default; any month that already has its
--    own owner_expenses row for this category is untouched, same as any
--    other template edit (see owner-finance.ts's
--    applyMonthlyExpenseTemplatesAction).
update monthly_expense_templates
set
  default_amount_minor = 133333,
  note = 'AED 7,000/yr license renewal (~AED 583/mo) + AED 9,000/yr accountant/bookkeeping (~AED 750/mo) = AED 1,333.33/mo, per docs/en/budget.md. Does not separately price Wio Essential''s own account fees -- fold those in here once known. Revisit once real SHAMS/accountant invoices exist.'
where category = 'Fixed Compliance & Accounting (SPC + Wio Essential + accounting)';

-- 2. UAE Corporate Tax (9% on net profit above an annual threshold, AED
--    375,000 by default) was not provisioned anywhere in the P&L -- the
--    existing "Bookkeeping, VAT & corporate tax filing" cost is the
--    accountant's FILING SERVICE fee, not a tax set-aside. This is a
--    single-row settings table (same singleton pattern as
--    global_spend_cap, 0005) so the owner can toggle it on/off and
--    adjust the rate/threshold if the law changes, rather than
--    hardcoding either in application code.
create table corporate_tax_settings (
  id uuid primary key default '00000000-0000-0000-0000-000000000001',
  enabled boolean not null default false,
  rate numeric not null default 0.09,
  annual_threshold_aed_minor bigint not null default 37500000,
  updated_at timestamptz not null default now(),
  constraint corporate_tax_settings_singleton check (id = '00000000-0000-0000-0000-000000000001')
);

insert into corporate_tax_settings (id) values ('00000000-0000-0000-0000-000000000001');

comment on table corporate_tax_settings is
  'Singleton row controlling the Net Profit P&L''s UAE Corporate Tax provision line. Disabled by default -- an owner decision once Corporate Tax registration (see the legal_corporate_tax_registration Go-Live item) is actually confirmed. The monthly figure is a pro-rated ESTIMATE (annual_threshold_aed_minor / 12), not a real cumulative-annual calculation -- true liability depends on actual annual taxable profit and belongs with the accountant at year-end.';

alter table corporate_tax_settings enable row level security;

create policy corporate_tax_settings_owner_only on corporate_tax_settings
  for all using (is_platform_owner()) with check (is_platform_owner());
