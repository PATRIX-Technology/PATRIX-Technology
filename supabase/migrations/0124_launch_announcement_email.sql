-- ============================================================================
-- 0124_launch_announcement_email.sql
-- Mirrors migrations 0110 (Founding Member launch email) and 0116
-- (plan_claims launch email), but for the broadest audience yet: EVERY
-- tenant, family or nursery, with or without a plan_claims row or a
-- founding_member_discount flag -- the segment neither of the other two
-- tools reaches. See go_live_checklist_items
-- 'stripe_cutover_email_all_registered_users_on_launch' (0123).
-- ============================================================================

alter table tenants add column launch_announcement_email_sent_at timestamptz;

comment on column tenants.launch_announcement_email_sent_at is
  'Set once sendLaunchAnnouncementEmailAction actually emails this tenant (src/lib/actions/owner-launch-announcement.ts) -- guards against double-sending. Null until then. Distinct from tenants.founding_member_launch_email_sent_at (0110) and tenants.plan_claim_launch_email_sent_at (0116), which each cover a narrower segment.';

-- Owner-only: every tenant (family or nursery) with an email address to
-- reach them at, whether or not they already have an active
-- subscription or already got this email -- same tenant_members ->
-- auth.users join as 0110/0116, just without the plan_claims/
-- founding_member_discount filter those narrower tools apply.
create or replace function get_launch_announcement_email_recipients()
returns table (
  tenant_id uuid,
  tenant_name text,
  tenant_type text,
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
  select distinct on (t.id)
    t.id as tenant_id,
    t.name as tenant_name,
    t.tenant_type,
    tm.user_id,
    u.email::text,
    coalesce(s.status = 'active', false) as already_subscribed,
    (t.launch_announcement_email_sent_at is not null) as already_sent
  from tenants t
  join tenant_members tm on tm.tenant_id = t.id
  join auth.users u on u.id = tm.user_id
  left join subscriptions s on s.tenant_id = t.id
  where u.email is not null
  order by t.id, tm.created_at asc;
end;
$$;

revoke all on function get_launch_announcement_email_recipients() from public, anon;
grant execute on function get_launch_announcement_email_recipients() to authenticated;

-- Owner-only: marks the given tenants as emailed, idempotently.
create or replace function mark_launch_announcement_email_sent(target_tenant_ids uuid[])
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
  set launch_announcement_email_sent_at = now()
  where id = any(target_tenant_ids) and launch_announcement_email_sent_at is null;
end;
$$;

revoke all on function mark_launch_announcement_email_sent(uuid[]) from public, anon;
grant execute on function mark_launch_announcement_email_sent(uuid[]) to authenticated;
