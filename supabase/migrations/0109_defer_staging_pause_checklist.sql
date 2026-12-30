-- ============================================================================
-- 0109_defer_staging_pause_checklist.sql
--
-- Founder decision: with no paying customers yet, staging.ownlystories.com
-- isn't worth the ongoing setup time right now -- focus stays on
-- Production. staging deployments are paused (new builds for the staging
-- git branch are skipped via the project's Ignored Build Step in Vercel;
-- the already-built deployment stays frozen behind the existing Vercel
-- Authentication gate, same as before -- see docs/DECISIONS.md). Nothing
-- was deleted: the staging git branch, the isolated ownly-staging Supabase
-- project, and every env var already set up for it (NEXT_PUBLIC_SUPABASE_URL
-- / NEXT_PUBLIC_SUPABASE_ANON_KEY / RESEND_API_KEY, branch-scoped to
-- staging) all stay intact for when this is picked back up.
--
-- Adds a new "Deferred / Post-Launch (Non-Urgent)" section to the Go-Live
-- checklist (src/components/dashboard/OwnerGoLiveSection.tsx owns section
-- ordering + item-id-per-section, same as every prior section) logging:
--   1. staging_paused_temporarily -- the pause itself, already done.
--   2. staging_reenable_isolated_service_role -- the one remaining step
--      (setting SUPABASE_SERVICE_ROLE_KEY for the staging branch) needed
--      before staging can safely resume, since resuming as-is would run
--      service-role calls against Production while anon-key calls hit
--      ownly-staging.
-- ============================================================================

insert into go_live_checklist_items (id, section, status, completed_at) values
  ('staging_paused_temporarily', 'deferred_post_launch', 'done', now()),
  ('staging_reenable_isolated_service_role', 'deferred_post_launch', 'pending', null)
on conflict (id) do nothing;
