-- Makes MFA mandatory for the Partner Portal, matching the Owner Portal
-- (migration 0031_require_aal2_for_platform_owner.sql): partners can edit
-- their own payout bank/Wise/Payoneer routing details (0063_partner_portal)
-- and earn real commission, so a compromised partner session is a direct
-- fraud vector -- an attacker who steals a partner's password could
-- silently redirect a future payout to their own account. A Next.js page
-- gate alone isn't defense in depth: partners_self_update had no AAL
-- check, so a valid aal1 access token could still call
-- `supabase.from('partners').update(...)` directly (e.g. straight against
-- PostgREST), bypassing the app's own MFA redirect entirely.
--
-- Requiring aal2 for the WHOLE row (not just payout_method/payout_details)
-- is deliberate: Postgres RLS policies apply per-row, not per-column, so
-- there is no clean way to let display_name through at aal1 while still
-- blocking payout_details in the same UPDATE policy. The extra step-up
-- friction on a display-name edit is an acceptable cost for guaranteed
-- protection on the field that actually moves money.
drop policy if exists partners_self_update on partners;

create policy partners_self_update on partners
  for update
  using (id = auth.uid() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
  with check (id = auth.uid() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2');
