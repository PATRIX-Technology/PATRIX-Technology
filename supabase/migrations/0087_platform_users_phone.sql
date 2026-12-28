-- get_platform_users() (0054) returned email but not phone, so a
-- phone-OTP sign-up (the only method nursery/family phone sign-up
-- offers, PhoneNurserySignUpForm / PhoneFamilySignUpForm) showed up in
-- /owner/users with no contact info at all -- the owner had a name and
-- nothing to actually reach them on. Adds phone to the same
-- security-definer, is_platform_owner()-gated RPC, same reasoning as
-- 0054's own comment for why this needs security definer (auth.users
-- isn't exposed via PostgREST/RLS to normal queries).
--
-- Postgres won't let `create or replace function` change a function's
-- OUT-parameter row type in place (adding the `phone` column counts as
-- changing it) -- drop and recreate instead.
drop function if exists get_platform_users();

create function get_platform_users()
returns table (
  user_id uuid,
  email text,
  phone text,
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
    u.phone::text,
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
