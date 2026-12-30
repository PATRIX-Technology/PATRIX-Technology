-- ============================================================================
-- 0112_staging_cleanup_fully_done.sql
-- Follow-up to 0109's staging pause: the founder found the isolated
-- ownly-staging Supabase project (0050/0051) was actively billing its own
-- compute on top of the org's base Pro subscription -- Supabase bills
-- compute per project, and a second project isn't covered by the base
-- plan. Pausing isn't available on a paid-plan org (Supabase only allows
-- pausing on the Free plan), so the only way to actually zero that charge
-- without touching Production was to delete the ownly-staging project
-- outright, which the founder then did via the Supabase dashboard.
--
-- Logs that as fully done, and corrects staging_reenable_isolated_service_role
-- (0109), which previously assumed ownly-staging still existed and only
-- needed its service_role key wired -- resuming staging now means creating
-- a brand new isolated Supabase project from scratch, not reconnecting an
-- existing one. Item copy lives in src/messages/*.json keyed by id, same
-- as every other row in this table.
-- ============================================================================

insert into go_live_checklist_items (id, section, status, completed_at) values
  ('staging_isolated_project_deleted', 'deferred_post_launch', 'done', now())
on conflict (id) do nothing;
