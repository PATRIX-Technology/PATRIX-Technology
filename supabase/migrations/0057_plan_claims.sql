-- One-tap post-sign-up plan claim: a signed-in family tenant (who has
-- either already claimed their Founding Member free story, or signed up
-- after the 20-spot free-story cap was reached) picks a plan + billing
-- interval + currency and taps once to claim it -- no form, since
-- tenant_id/plan details all come from the signed-in session. Captured
-- here because self-serve Stripe checkout for Family/Family Plus isn't
-- live yet (FEATURE_BILLING flag off) -- see
-- src/components/dashboard/PlanClaimCard.tsx and
-- src/lib/actions/plan-claim.ts. Mirrors founding_member_claims'
-- RLS shape (is_tenant_member for the tenant's own access, owner-only
-- for the founder), but allows multiple rows per tenant (changing your
-- mind and claiming again is fine -- the founder just sees the latest).
create table plan_claims (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  plan_key text not null,
  billing_interval text not null check (billing_interval in ('monthly', 'annual')),
  currency text not null check (currency in ('USD', 'AED')),
  discount_percent smallint,
  claimed_at timestamptz not null default now()
);

alter table plan_claims enable row level security;

create policy plan_claims_tenant_insert on plan_claims
  for insert with check (is_tenant_member(tenant_id));

create policy plan_claims_tenant_select on plan_claims
  for select using (is_tenant_member(tenant_id) or is_platform_owner());

comment on table plan_claims is
  'One-tap "claim this plan" records from the dashboard PlanClaimCard, for a signed-in family tenant, captured because self-serve Stripe checkout for Family/Family Plus is not live yet (FEATURE_BILLING flag off). discount_percent is set only when the claim was annual and the live founding_member_program discount applied. The founder follows up manually to complete onboarding -- see the Owner Portal "Plan Claims" tab; many tenants will also message the founder directly on WhatsApp with the same details via the card''s own fast-path link. Once FEATURE_BILLING ships, PlanClaimCard should route straight to /api/billing/checkout instead and this table becomes a historical record.';
