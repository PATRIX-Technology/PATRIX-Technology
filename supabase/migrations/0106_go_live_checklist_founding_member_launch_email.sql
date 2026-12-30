-- Adds one new Go-Live Checklist item (same seed pattern as 0075/0081/0086):
-- a reminder to email every family tenant that already locked in a
-- Founding Member discount (tenants.founding_member_discount = true,
-- whether or not they also have a partner referral code on file) once
-- real launch happens, so they come back and actually subscribe at
-- their locked-in rate (40% annual / 10% monthly, per
-- founding_member_program -- see migration 0105) instead of forgetting
-- about it. Item copy lives in src/messages/*.json keyed by id, same as
-- every other row in this table; this migration only inserts state.
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('qa_email_founding_members_on_launch', 'final_qa', 'pending', null)
on conflict (id) do nothing;
