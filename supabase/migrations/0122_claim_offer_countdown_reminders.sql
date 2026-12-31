-- ============================================================================
-- 0122_claim_offer_countdown_reminders.sql
-- Fixes a real double-send race in runOfferCountdownRemindersOnce
-- (src/lib/jobs/offer-countdown-reminders.ts): it used to SELECT due rows,
-- send the email, and only THEN UPDATE reminder_sent_at. Two overlapping
-- invocations of the cron route (e.g. the existing hourly GitHub Actions
-- run overlapping a manual retry, or -- once the planned Vercel Cron
-- migration lands -- the old and new schedules briefly running side by
-- side) could both SELECT the same unreminded row before either UPDATE
-- lands, and both send the reminder email to the same family.
--
-- Same fix pattern this codebase already uses for claim_next_story_job()
-- (migration 0006): claim atomically, in the same statement that checks
-- eligibility, using FOR UPDATE SKIP LOCKED so a concurrent call simply
-- skips a row another transaction is already claiming rather than
-- double-claiming it.
-- ============================================================================

create or replace function claim_due_offer_countdown_reminders(reminder_window interval default interval '2 hours')
returns setof offer_countdowns
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select id
    from offer_countdowns
    where claimed_at is null
      and reminder_sent_at is null
      and expires_at <= now() + reminder_window
      and expires_at > now()
    for update skip locked
  )
  update offer_countdowns
  set reminder_sent_at = now()
  from due
  where offer_countdowns.id = due.id
  returning offer_countdowns.*;
end;
$$;

-- Only the service role should ever call this (the cron route runs with
-- the service-role key) -- no grant to `authenticated` or `anon`. Revoking
-- from PUBLIC also strips the implicit access `service_role` gets via the
-- PUBLIC pseudo-role by default, so it needs its own explicit grant --
-- same pattern already used for other service-role-only RPCs (e.g.
-- sync_quota_to_plan in migration 0016, service_consume_story_quota in
-- 0027, record_ai_spend in 0029, refund_page_regeneration in 0055).
revoke all on function claim_due_offer_countdown_reminders(interval) from public, anon, authenticated;
grant execute on function claim_due_offer_countdown_reminders(interval) to service_role;
