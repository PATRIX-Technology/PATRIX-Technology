-- ============================================================================
-- 0055_tiered_regeneration_caps.sql
-- Ties the manual "regenerate this page" cap to the tenant's subscription
-- tier instead of one flat number for everyone: 2 once a tenant's
-- subscription is 'active' (a paying Family/Family Plus or nursery plan), 1
-- otherwise -- 'trialing' covers both a nursery's free 30-day pilot and a
-- Founding Member's single free story alike, 'past_due'/'canceled'/
-- 'incomplete' the same as any other non-paying tenant. This supersedes the
-- `is_free_trial` hard 0-cap added by migration 0050 -- that flag no longer
-- has any special-case effect on the regeneration cap; a free-trial story's
-- cap is 1 simply because its tenant's subscription is still 'trialing',
-- the same rule every other not-yet-paying tenant gets. See
-- docs/DECISIONS.md "Tiered regeneration cap: 2 for paid, 1 for free/pilot".
--
-- Also fixes a real cost-control gap: regenerate_count used to bump the
-- moment a regeneration was QUEUED, so a Gemini call that ultimately failed
-- (network error, provider error, retries exhausted) still permanently
-- burned one of the tenant's 1-2 allowed regenerations for nothing. A new
-- `story_jobs.is_regeneration` flag lets the worker tell a regeneration job
-- apart from an original-generation job, so it can refund the count back
-- when (and only when) that specific job is ultimately marked FAILED -- see
-- src/lib/jobs/worker.ts.
-- ============================================================================

alter table story_jobs add column is_regeneration boolean not null default false;

comment on column story_jobs.is_regeneration is
  'Set by regenerate_story_page() when it queues a GENERATE_PAGE_IMAGE job for a manual "regenerate this page" click (never for an original story-creation job). The worker refunds the page''s regenerate_count by 1 if a job with this flag is ultimately marked FAILED, so a failed Gemini/network call never permanently consumes the tenant''s regeneration allowance.';

comment on column stories.is_free_trial is
  'Set once, right after create_story succeeds, for the single free story granted by claim_founding_member_spot(). No longer has a special-case effect on the regeneration cap as of migration 0055 -- a free-trial story gets the same cap as any other story belonging to a tenant whose subscription is not yet active (see regeneration_cap_for_tenant below).';

-- ---------------------------------------------------------------------------
-- regeneration_cap_for_tenant: the single source of truth for how many
-- manual regenerations one story gets, total across every page. Mirrored
-- (for display only) by regenerationCapForSubscriptionStatus() in
-- src/lib/domain/stories.ts -- this function is the real enforcement
-- boundary, called from inside regenerate_story_page below.
-- ---------------------------------------------------------------------------
create or replace function regeneration_cap_for_tenant(target_tenant_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when (select status from subscriptions where tenant_id = target_tenant_id) = 'active' then 2
    else 1
  end;
$$;

comment on function regeneration_cap_for_tenant(uuid) is
  'How many manual "regenerate this page" clicks a tenant''s story gets, total across every page: 2 once their subscription is active (a paying Family/Family Plus or nursery plan), 1 otherwise -- covers a nursery''s free pilot and a Founding Member''s free trial story alike, both still ''trialing'' until they actually pay.';

grant execute on function regeneration_cap_for_tenant(uuid) to authenticated;

create or replace function regenerate_story_page(
  target_story_id uuid,
  target_page_id uuid,
  new_text text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  story stories%rowtype;
  page story_pages%rowtype;
  story_regenerations_used integer;
  cap integer;
begin
  select * into story from stories where id = target_story_id;
  if story.id is null then
    raise exception 'Story not found';
  end if;

  if not is_tenant_member(story.tenant_id) then
    raise exception 'Not authorized for this story';
  end if;

  if story.status = 'APPROVED' then
    raise exception 'This story has already been approved and can no longer be regenerated.';
  end if;

  select * into page from story_pages where id = target_page_id and story_id = target_story_id;
  if page.id is null then
    raise exception 'Page not found';
  end if;

  cap := regeneration_cap_for_tenant(story.tenant_id);

  select coalesce(sum(regenerate_count), 0) into story_regenerations_used
  from story_pages where story_id = target_story_id;

  if story_regenerations_used >= cap then
    raise exception 'This story has already used all % allowed regeneration(s). Contact support if it still needs fixing.', cap;
  end if;

  update story_pages
  set image_status = 'QUEUED',
      attempts = 0,
      regenerate_count = page.regenerate_count + 1,
      last_error = null,
      text = coalesce(new_text, text)
  where id = target_page_id;

  insert into story_jobs (story_id, page_id, job_type, is_regeneration)
  values (target_story_id, target_page_id, 'GENERATE_PAGE_IMAGE', true);

  update stories set status = 'GENERATING' where id = target_story_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- refund_page_regeneration: called by the worker (service-role only) when a
-- regeneration job is ultimately marked FAILED, so a Gemini/network failure
-- never permanently consumes the tenant's regeneration allowance. A plain
-- SQL function doing one atomic UPDATE -- no read-then-write race even
-- without a fetched "current count" to work from.
-- ---------------------------------------------------------------------------
create or replace function refund_page_regeneration(target_page_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update story_pages
  set regenerate_count = greatest(regenerate_count - 1, 0)
  where id = target_page_id;
$$;

comment on function refund_page_regeneration(uuid) is
  'Worker-only: reverses the regenerate_count bump regenerate_story_page made when a regeneration job it queued is ultimately marked FAILED (retries exhausted, non-retryable error, or spend cap) -- so a failed call never permanently burns one of the tenant''s 1-2 allowed regenerations.';

revoke all on function refund_page_regeneration(uuid) from public, anon, authenticated;
grant execute on function refund_page_regeneration(uuid) to service_role;
