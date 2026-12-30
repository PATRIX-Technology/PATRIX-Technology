-- ============================================================================
-- 0110_founding_member_cap_alert_and_launch_email.sql
-- Two founder-requested automations for the Founding Member program:
--
-- 1. An automatic owner email the moment the 20th (cap) spot is actually
--    used. The public cap is consumed by claim_free_trial_story() (0062),
--    not claim_founding_member_spot() -- a claim only reserves a spot,
--    the free story being created is what counts against the cap (0058).
--    So this is the function that needs to detect "that was the last
--    one", not the claim function. Its return type changes from a bare
--    boolean to a row carrying both signals, which Postgres won't let
--    create-or-replace do in place -- drop first.
--
-- 2. A one-click "send go-live email to all founding members" owner
--    action (built, not fired automatically -- the founder wants to
--    review/time it at real launch, per their own request). Needs a way
--    to look up an email address per claimed tenant (tenant_members ->
--    auth.users, same join get_platform_users() (0054) already uses) and
--    a way to avoid double-sending if the owner triggers it more than
--    once, hence the new sent_at column on tenants.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Cap-reached signal on claim_free_trial_story()
-- ----------------------------------------------------------------------------

drop function if exists claim_free_trial_story(uuid);

create function claim_free_trial_story(target_story_id uuid)
returns table (claimed boolean, cap_just_reached boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
  v_cap integer;
  v_claimed_after integer;
begin
  select tenant_id into v_tenant_id from stories where id = target_story_id;
  if v_tenant_id is null then
    raise exception 'Story not found';
  end if;

  if not is_tenant_member(v_tenant_id) then
    raise exception 'Not authorized for this account';
  end if;

  if not exists (
    select 1 from founding_member_claims
    where tenant_id = v_tenant_id and story_created_at is null
  ) then
    return query select false, false;
    return;
  end if;

  begin
    update stories set is_free_trial = true where id = target_story_id;
  exception when unique_violation then
    -- stories_one_free_trial_per_tenant fired: a concurrent call for
    -- this same tenant committed its own free-trial tag first.
    return query select false, false;
    return;
  end;

  update founding_member_claims
  set story_created_at = now()
  where tenant_id = v_tenant_id and story_created_at is null;

  -- Re-counts in the same transaction, right after the update above, so
  -- this reads the tenant's own just-committed row -- correctly flags
  -- whichever call actually pushes the count to the cap.
  select cap into v_cap from founding_member_program where id = true;
  select count(*) into v_claimed_after from founding_member_claims where story_created_at is not null;

  return query select true, (v_claimed_after >= v_cap);
end;
$$;

revoke all on function claim_free_trial_story(uuid) from public, anon;
grant execute on function claim_free_trial_story(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. One-click "send go-live email to founding members"
-- ----------------------------------------------------------------------------

alter table tenants add column founding_member_launch_email_sent_at timestamptz;

comment on column tenants.founding_member_launch_email_sent_at is
  'Set once sendFoundingMemberLaunchEmailAction actually emails this tenant (src/lib/actions/owner-founding-members.ts) -- guards against double-sending if the owner triggers the one-click button more than once. Null until then.';

-- Owner-only: every family tenant that locked in the Founding Member
-- discount, with an email address to reach them at (tenant_members ->
-- auth.users, same join get_platform_users() (0054) needed for the same
-- reason -- not a direct FK PostgREST can embed) and whether they already
-- have an active paid subscription (no need to prompt someone who's
-- already paying) or already got this email. The owner action filters to
-- not-yet-sent, not-yet-subscribed rows before actually sending.
create or replace function get_founding_member_launch_email_recipients()
returns table (
  tenant_id uuid,
  tenant_name text,
  user_id uuid,
  email text,
  already_subscribed boolean,
  already_sent boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  return query
  select
    t.id as tenant_id,
    t.name as tenant_name,
    tm.user_id,
    u.email::text,
    coalesce(s.status = 'active', false) as already_subscribed,
    (t.founding_member_launch_email_sent_at is not null) as already_sent
  from tenants t
  join tenant_members tm on tm.tenant_id = t.id
  join auth.users u on u.id = tm.user_id
  left join subscriptions s on s.tenant_id = t.id
  where t.founding_member_discount = true
    and u.email is not null
  order by t.name;
end;
$$;

grant execute on function get_founding_member_launch_email_recipients() to authenticated;

-- Owner-only: marks the given tenants as emailed, idempotently. Called
-- once per send, right after sendFoundingMemberLaunchEmailAction actually
-- dispatches the emails for that batch.
create or replace function mark_founding_member_launch_email_sent(target_tenant_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  update tenants
  set founding_member_launch_email_sent_at = now()
  where id = any(target_tenant_ids) and founding_member_launch_email_sent_at is null;
end;
$$;

grant execute on function mark_founding_member_launch_email_sent(uuid[]) to authenticated;
