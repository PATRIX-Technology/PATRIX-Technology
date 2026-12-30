-- ============================================================================
-- 0111_lock_down_founding_member_launch_email_rpcs.sql
-- get_founding_member_launch_email_recipients() and
-- mark_founding_member_launch_email_sent() (0110) were brand new functions,
-- so Postgres's implicit default (EXECUTE granted to PUBLIC on creation)
-- applied -- unlike claim_free_trial_story, which inherited its prior
-- explicit "revoke ... from public, anon" across the create-or-replace in
-- the same migration. Both new RPCs already raise an exception for
-- anyone who isn't is_platform_owner(), so this isn't exploitable for
-- data, but one of them returns email addresses -- tightened to match
-- the same public/anon-revoked convention as every other owner-only PII
-- RPC in this codebase (get_platform_users, claim_free_trial_story).
-- ============================================================================

revoke all on function get_founding_member_launch_email_recipients() from public, anon;
revoke all on function mark_founding_member_launch_email_sent(uuid[]) from public, anon;
