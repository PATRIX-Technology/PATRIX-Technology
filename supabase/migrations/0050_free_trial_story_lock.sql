-- ============================================================================
-- 0050_free_trial_story_lock.sql
-- Marks a story created via the Founding Member free trial so it can be
-- given a stricter regeneration cap: 0, instead of the 1-per-story cap
-- (migration 0040) every other story gets. This is a small, additive
-- guard added to the existing regenerate_story_page function body -- its
-- signature and every other check it already performs are unchanged.
-- ============================================================================

alter table stories add column is_free_trial boolean not null default false;

comment on column stories.is_free_trial is
  'Set once, right after create_story succeeds, for the single free story granted by claim_founding_member_spot(). Free-trial stories get 0 regenerations (see regenerate_story_page below) instead of the normal 1-per-story cap.';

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

  if story.is_free_trial then
    raise exception 'Free trial stories cannot be regenerated.';
  end if;

  select * into page from story_pages where id = target_page_id and story_id = target_story_id;
  if page.id is null then
    raise exception 'Page not found';
  end if;

  select coalesce(sum(regenerate_count), 0) into story_regenerations_used
  from story_pages where story_id = target_story_id;

  if story_regenerations_used >= 1 then
    raise exception 'This story has already used its one allowed regeneration. Contact support if it still needs fixing.';
  end if;

  update story_pages
  set image_status = 'QUEUED',
      attempts = 0,
      regenerate_count = page.regenerate_count + 1,
      last_error = null,
      text = coalesce(new_text, text)
  where id = target_page_id;

  insert into story_jobs (story_id, page_id, job_type)
  values (target_story_id, target_page_id, 'GENERATE_PAGE_IMAGE');

  update stories set status = 'GENERATING' where id = target_story_id;
end;
$$;
