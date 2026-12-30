-- Real case that triggered this: a partner/nursery owner
-- (boopboopbabies@gmail.com) also wants to use Ownly as a family --
-- create her own personalized stories -- under the same login. Today
-- that's a dead end: getCurrentTenantContext() picks one arbitrary
-- tenant_members row per user (no switcher exists), and every
-- family-sign-up action treats "already has any tenant" as "already
-- onboarded" and never creates a second one. Decided with the founder:
-- rather than build self-serve multi-tenant sign-up (a bigger,
-- separate feature -- a real tenant switcher, a choice screen, etc.),
-- only the owner can grant an existing login a second (family) tenant,
-- from the Owner Portal. The dashboard still has no switcher yet, so
-- today this is only safe to use for logins that will mostly be
-- reached via a direct /family-side link rather than the generic
-- dashboard entry point -- see docs/DECISIONS.md.
--
-- Mirrors create_family_tenant (0019) exactly (tenant + tenant_members
-- + quotas + subscriptions rows, same zero-trial-story quota, same
-- 'nursery_owner' legacy role name for a tenant owner), except the
-- target is an arbitrary existing user chosen by the owner, not
-- auth.uid(), and it refuses to create a second family tenant for the
-- same login if one already exists.
create or replace function admin_grant_family_tenant(target_user_id uuid, family_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_tenant_id uuid;
  tenant_slug text;
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  if not exists (select 1 from auth.users where id = target_user_id) then
    raise exception 'No such user';
  end if;

  if exists (
    select 1
    from tenant_members tm
    join tenants t on t.id = tm.tenant_id
    where tm.user_id = target_user_id and t.tenant_type = 'family'
  ) then
    raise exception 'This login already has a family tenant';
  end if;

  tenant_slug := 'family-' || replace(target_user_id::text, '-', '');

  insert into tenants (name, slug, tenant_type)
  values (family_display_name, tenant_slug, 'family')
  returning id into new_tenant_id;

  insert into tenant_members (tenant_id, user_id, role)
  values (new_tenant_id, target_user_id, 'nursery_owner');

  insert into quotas (tenant_id, stories_included_this_period, stories_used_this_period)
  values (new_tenant_id, 0, 0);

  insert into subscriptions (tenant_id) values (new_tenant_id);

  return new_tenant_id;
end;
$$;

revoke all on function admin_grant_family_tenant(uuid, text) from public, anon;
grant execute on function admin_grant_family_tenant(uuid, text) to authenticated;
