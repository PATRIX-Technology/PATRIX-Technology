-- ============================================================================
-- 0125_fix_launch_announcement_email_tenant_type_cast.sql
-- 0124's get_launch_announcement_email_recipients() selected t.tenant_type
-- (an enum) into a declared `text` column without a cast -- every call
-- failed with "structure of query does not match function result type",
-- which the owner UI swallowed silently (LaunchAnnouncementEmailControl
-- just showed 0 pending / 0 sent, looking like nothing to send rather
-- than an error). Found when the founder reported the button greyed out
-- right after shipping it.
-- ============================================================================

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
    t.tenant_type::text,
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
