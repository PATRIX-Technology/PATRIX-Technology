-- ============================================================================
-- 0120_go_live_checklist_security_items.sql
-- Adds Go-Live checklist items for the GitHub-privacy/Vercel-Cron work
-- (migration-pending, see docs/DECISIONS.md), plus a new recurring
-- monthly-maintenance section. Item copy lives in src/messages/*.json
-- (see OwnerGoLiveSection.tsx's SECTIONS constant) -- this migration
-- only adds the status rows. Does not touch any existing item/section.
--
-- Deliberately does NOT duplicate items that already cover the same
-- ground: qa_supabase_backups already covers "backup confirmed + one
-- restore tested"; stripe_live_prices + stripe_livemode_isolation_verified
-- already cover "Stripe live prices set + test payments excluded from
-- profit"; security_rotate_exposed_api_keys already covers "exposed
-- keys replaced" (its own scan already ran this session, found nothing
-- live -- see docs/DECISIONS.md).
-- ============================================================================

-- Per a founder follow-up: these three are launch-blocking, not
-- post-launch cleanup -- the repo is still public, the cron jobs are
-- still running as GitHub Actions (not yet migrated to Vercel Cron),
-- and vendor accounts (Vercel/Supabase/Stripe/Resend) should require
-- 2FA before go-live, not after. Section is 'security_pre_launch', a
-- new section (see OwnerGoLiveSection.tsx's SECTIONS), not
-- 'security_post_launch' -- only security_rotate_exposed_api_keys (an
-- existing item, unaffected by this migration) stays there.
insert into go_live_checklist_items (id, section, status) values
  ('security_github_repo_private', 'security_pre_launch', 'pending'),
  ('security_vercel_cron_migration', 'security_pre_launch', 'pending'),
  ('security_vendor_2fa', 'security_pre_launch', 'pending'),
  ('qa_checkout_48h_rule', 'final_qa', 'pending'),
  ('recurring_security_access_review', 'recurring_monthly', 'pending'),
  ('recurring_remove_unused_access', 'recurring_monthly', 'pending')
on conflict (id) do nothing;
