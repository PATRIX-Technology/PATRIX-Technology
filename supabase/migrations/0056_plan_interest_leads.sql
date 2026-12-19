-- Pre-Stripe lead capture for the public "choose your plan" picker on the
-- marketing homepage (/[locale]#pricing). FEATURE_BILLING is off and there
-- is no live self-serve checkout for Family/Family Plus yet, so instead of
-- a Stripe redirect the picker lets a visitor pick an exact plan, billing
-- interval, and currency, then asks to be contacted -- see
-- src/components/marketing/PlanPicker.tsx. Mirrors the
-- founding_member_waitlist table's shape and RLS pattern (migration 0049):
-- public insert, owner-only select, no PII exposed to anonymous readers.
create table plan_interest_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  whatsapp_number text,
  plan_key text not null,
  billing_interval text not null check (billing_interval in ('monthly', 'annual')),
  currency text not null check (currency in ('USD', 'AED')),
  locale text,
  created_at timestamptz not null default now()
);

alter table plan_interest_leads enable row level security;

create policy plan_interest_leads_insert on plan_interest_leads
  for insert with check (true);

create policy plan_interest_leads_owner_select on plan_interest_leads
  for select using (is_platform_owner());

comment on table plan_interest_leads is
  'Leads from the public pricing picker (PlanPicker.tsx) on the marketing homepage, captured because self-serve Stripe checkout for Family/Family Plus is not live yet (FEATURE_BILLING flag off). An annual submission additionally claims the live founding_member_program.discount_percent off; the founder follows up manually either way. Once FEATURE_BILLING ships and the full account+payment flow is live for consumer plans, PlanPicker should route straight to /api/billing/checkout instead and this table becomes a historical record.';
