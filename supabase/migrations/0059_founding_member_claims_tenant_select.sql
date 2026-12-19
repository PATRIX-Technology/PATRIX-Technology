-- ============================================================================
-- 0059_founding_member_claims_tenant_select.sql
-- founding_member_claims (0049) only ever had an owner-select RLS policy --
-- a family tenant's own members could never select their own claim row.
-- That meant the dashboard's "has this tenant already claimed?" check,
-- run through the normal RLS-respecting client (not a SECURITY DEFINER
-- RPC), silently read back zero rows every time, even for a tenant that
-- really had claimed: the "Claim my free story" card kept reappearing on
-- every page reload, and clicking it again just errored out --
-- claim_founding_member_spot()'s own `exists` check blocks the actual
-- duplicate row, but the UI gave no indication the spot was already
-- taken, so the button never looked like a one-time action.
--
-- Adds a tenant-member select policy scoped to is_tenant_member(tenant_id)
-- -- same idiom as subscriptions_tenant_select / quotas_tenant_select
-- (0004) -- so a tenant can see its own claim row (including
-- story_created_at from migration 0058) but never anyone else's.
-- whatsapp_number is PII but it's the tenant's own number, same as any
-- other profile detail they already have full access to.
-- ============================================================================

create policy founding_member_claims_tenant_select on founding_member_claims
  for select using (is_tenant_member(tenant_id));
