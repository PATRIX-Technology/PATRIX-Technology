-- ============================================================================
-- 0114_lock_down_accept_partner_invite.sql
-- accept_partner_invite() (0113) was a brand new function, so Postgres's
-- implicit default (EXECUTE granted to PUBLIC on creation) applied --
-- same issue already caught and fixed once this session for the founding
-- member launch-email RPCs (0111). It already requires auth.uid() to be
-- non-null, so this isn't exploitable, but tightened to match the
-- convention every other invite/accept RPC in this codebase follows
-- (accept_staff_invite grants only to authenticated, no public/anon).
-- ============================================================================

revoke all on function accept_partner_invite(text, text) from public, anon;
grant execute on function accept_partner_invite(text, text) to authenticated;
