-- ============================================================================
-- 0062_atomic_free_trial_story_claim.sql
-- Closes a race in createStoryAction's old free-trial tagging: it read
-- "has this tenant already used its free story?" (stories.is_free_trial)
-- and then wrote the tag as two separate round trips from the app, with
-- no lock between them. Two concurrent createStoryAction calls for the
-- same Founding Member tenant could both see "not used yet" before
-- either write landed, and both would end up tagged is_free_trial = true
-- -- two free stories instead of the one the program grants.
--
-- Fixed at the DB level, not just by re-ordering the app code: a partial
-- unique index makes "at most one is_free_trial story per tenant" a
-- constraint Postgres itself enforces, and a single SECURITY DEFINER RPC
-- does the eligibility check + tag + story_created_at stamp in one
-- statement-level transaction, catching the index's unique_violation as
-- "someone else already won this" rather than letting it bubble up as an
-- unhandled error.
-- ============================================================================

-- Enforces the invariant directly: among stories flagged is_free_trial,
-- tenant_id can appear at most once. This is what actually closes the
-- race -- the RPC below is just the one place that now hits it cleanly.
create unique index stories_one_free_trial_per_tenant
  on stories (tenant_id)
  where is_free_trial;

-- Replaces the old "check stories.is_free_trial, then update, then call
-- mark_founding_member_story_created" sequence that used to live in
-- createStoryAction (src/lib/actions/stories.ts) across three separate
-- round trips. Returns true only if this call is the one that actually
-- claimed the tenant's free trial story; false for a tenant with no
-- unused Founding Member claim, or for the loser of a concurrent race
-- against another call for the same tenant.
create or replace function claim_free_trial_story(target_story_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
begin
  select tenant_id into v_tenant_id from stories where id = target_story_id;
  if v_tenant_id is null then
    raise exception 'Story not found';
  end if;

  if not is_tenant_member(v_tenant_id) then
    raise exception 'Not authorized for this account';
  end if;

  -- Same eligibility rule the old app code checked up front: only a
  -- tenant that claimed a Founding Member spot and hasn't used it yet
  -- qualifies. Checking it here (not just in the app) means a bare RPC
  -- call can never tag a non-qualifying tenant's story, race or not.
  if not exists (
    select 1 from founding_member_claims
    where tenant_id = v_tenant_id and story_created_at is null
  ) then
    return false;
  end if;

  begin
    update stories set is_free_trial = true where id = target_story_id;
  exception when unique_violation then
    -- stories_one_free_trial_per_tenant fired: a concurrent call for
    -- this same tenant committed its own free-trial tag first.
    return false;
  end;

  update founding_member_claims
  set story_created_at = now()
  where tenant_id = v_tenant_id and story_created_at is null;

  return true;
end;
$$;

revoke all on function claim_free_trial_story(uuid) from public, anon;
grant execute on function claim_free_trial_story(uuid) to authenticated;
