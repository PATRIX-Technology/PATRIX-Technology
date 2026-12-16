-- ============================================================================
-- 0054_platform_users_admin_rpc.sql
-- Owner-only RPC exposing registered users (email, signup provider, their
-- tenant) so /owner/users can list everyone who has signed up, in real
-- time. Nothing in the existing schema surfaces auth.users/auth.identities
-- to the app layer -- `profiles` has no email column, and the only
-- existing provider check (claim_founding_member_spot, 0049) is scoped to
-- auth.uid() for the calling user only, not a cross-user admin listing.
--
-- SECURITY DEFINER so it can read auth.users/auth.identities (not exposed
-- via PostgREST/RLS to normal queries), but gated by an explicit
-- is_platform_owner() check inside the function body -- callers who are
-- not the platform owner get an error, not another user's data.
-- ============================================================================

create or replace function get_platform_users()
returns table (
  user_id uuid,
  email text,
  created_at timestamptz,
  provider text,
  tenant_id uuid,
  tenant_name text,
  tenant_type tenant_type,
  tenant_role tenant_role,
  is_platform_owner boolean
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
    u.id as user_id,
    u.email::text,
    u.created_at,
    coalesce(
      (
        select i.provider
        from auth.identities i
        where i.user_id = u.id and i.provider <> 'email'
        order by i.created_at asc
        limit 1
      ),
      case when u.phone is not null and length(u.phone) > 0 then 'phone' else 'email' end
    ) as provider,
    tm.tenant_id,
    t.name as tenant_name,
    t.tenant_type,
    tm.role as tenant_role,
    coalesce(p.is_platform_owner, false) as is_platform_owner
  from auth.users u
  left join tenant_members tm on tm.user_id = u.id
  left join tenants t on t.id = tm.tenant_id
  left join profiles p on p.id = u.id
  order by u.created_at desc;
end;
$$;

grant execute on function get_platform_users() to authenticated;
