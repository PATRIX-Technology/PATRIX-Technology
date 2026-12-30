-- Reverts 0078_partner_mfa.sql's aal2 requirement: per founder decision,
-- MFA is now optional (recommended) for the Partner Portal, matching the
-- regular tenant dashboard, instead of mandatory like the Owner Portal.
-- Partner accounts still control real payout routing details
-- (payout_method/payout_details -- 0063_partner_portal), so this is a
-- deliberate acceptance of the account-takeover-redirects-a-payout risk
-- 0078 described, traded for less onboarding friction. See
-- docs/DECISIONS.md "MFA made optional for the Partner Portal".
drop policy if exists partners_self_update on partners;

create policy partners_self_update on partners
  for update
  using (id = auth.uid())
  with check (id = auth.uid());
