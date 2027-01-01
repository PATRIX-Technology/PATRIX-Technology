-- ============================================================================
-- 0123_go_live_checklist_launch_email_all_users.sql
-- Adds one new Go-Live checklist item: a launch-announcement email to
-- every registered tenant (family AND nursery), regardless of plan
-- status -- broader than the two existing launch-email items, which are
-- each scoped to one segment:
--   - stripe_cutover_email_plan_claimants_on_launch -> only tenants with
--     a plan_claims row (family tenants who tapped "claim this plan").
--   - founding_member launch email (0106/0133) -> only
--     founding_member_discount tenants.
-- Neither covers a family/nursery tenant who never claimed anything and
-- has no plan at all -- this item is the reminder to build and trigger
-- that send. Item copy lives in src/messages/*.json (see
-- OwnerGoLiveSection.tsx's SECTIONS constant) -- this migration only
-- adds the status row. Does not touch any existing item/section.
-- ============================================================================

insert into go_live_checklist_items (id, section, status) values
  ('stripe_cutover_email_all_registered_users_on_launch', 'stripe_cutover', 'pending')
on conflict (id) do nothing;
