-- ============================================================================
-- 0060_partner_codes.sql
-- Lightweight influencer/partner attribution ahead of the 2027 launch —
-- plain-text codes a partner hands out by hand, no referral links, no
-- Partner Portal, no payout math yet (see docs/DECISIONS.md). Just enough
-- to know who signed up under which code.
--
-- Deliberately NOT a raw column grant: migration 0029 locked profiles
-- down to exactly two client-writable columns (full_name, mfa_enrolled)
-- after finding a privilege-escalation hole from the default Supabase
-- grant. Following that same pattern, partner_code is settable only
-- through set_partner_code() below — normalizes (trim+uppercase),
-- never fails on an empty/unrecognized code (just a silent no-op), and
-- is first-write-wins so a user can't repeatedly change their
-- attribution after the fact.
-- ============================================================================

alter table profiles
  add column partner_code text,
  add column partner_code_applied_at timestamptz;

comment on column profiles.partner_code is
  'Plain-text influencer/partner code the user entered at signup or via the dashboard prompt. Not validated against a known list -- whatever string they typed, normalized to trim+uppercase. Set once via set_partner_code(), never overwritten after.';
comment on column profiles.partner_code_applied_at is
  'When partner_code was first set. Null if never set. Not client-writable even indirectly -- only set_partner_code() touches it.';

create index profiles_partner_code_idx on profiles (partner_code) where partner_code is not null;

create or replace function set_partner_code(code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized text;
begin
  normalized := nullif(upper(btrim(code)), '');
  if normalized is null then
    return;
  end if;

  update profiles
  set partner_code = normalized,
      partner_code_applied_at = now()
  where id = auth.uid()
    and partner_code is null;
end;
$$;

revoke all on function set_partner_code(text) from public, anon;
grant execute on function set_partner_code(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Owner-only read: every user with a partner_code, their account/tenant,
-- and (if they have one) their subscription status -- same shape and
-- same is_platform_owner() gating as get_platform_users() (0054).
-- Grouping by partner_code and counting monthly vs. annual happens in
-- the owner page itself from these flat rows, same as that RPC.
--
-- billing_interval is inferred from the subscription's own period length
-- rather than stored -- subscriptions (0004) never recorded which Stripe
-- price (monthly vs. annual) was purchased, only the resulting period
-- dates. A ~30-day period reads as monthly, a ~365-day period as annual;
-- no real plan has a period in between, so this is unambiguous without
-- touching the billing webhook for a lightweight tracking feature.
-- ---------------------------------------------------------------------------
create or replace function get_partner_code_signups()
returns table (
  user_id uuid,
  email text,
  full_name text,
  partner_code text,
  partner_code_applied_at timestamptz,
  signed_up_at timestamptz,
  tenant_id uuid,
  tenant_name text,
  tenant_type tenant_type,
  subscription_status subscription_status,
  billing_interval text,
  plan_name text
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
    p.full_name,
    p.partner_code,
    p.partner_code_applied_at,
    u.created_at as signed_up_at,
    tm.tenant_id,
    t.name as tenant_name,
    t.tenant_type,
    s.status as subscription_status,
    case
      when s.current_period_start is null or s.current_period_end is null then null
      when s.current_period_end - s.current_period_start > interval '60 days' then 'annual'
      else 'monthly'
    end as billing_interval,
    pl.name as plan_name
  from profiles p
  join auth.users u on u.id = p.id
  left join tenant_members tm on tm.user_id = p.id
  left join tenants t on t.id = tm.tenant_id
  left join subscriptions s on s.tenant_id = tm.tenant_id
  left join plans pl on pl.id = s.plan_id
  where p.partner_code is not null
  order by p.partner_code, u.created_at desc;
end;
$$;

revoke all on function get_partner_code_signups() from public, anon;
grant execute on function get_partner_code_signups() to authenticated;
