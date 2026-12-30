-- ============================================================================
-- 0113_partner_invite_without_signup.sql
-- approve_partner_application() (0063) can only create a partner record by
-- linking it to an auth.users row matching the applicant's email -- so it
-- failed outright for every applicant who submitted the public
-- /partner/apply form (email + name only, no account required) without
-- already having an Ownly login. Founder feedback: a partner applicant
-- shouldn't need to go through the full family/nursery customer signup
-- first -- "partner only" should be enough on its own.
--
-- Fixed the same way staff invites (0025) solved the identical problem:
-- auth.users (login identity), tenant_members (family/nursery membership)
-- and partners (partner identity) are all separately keyed, so a person
-- can be any combination -- partner-only, partner + family, partner +
-- nursery, or a nursery user later also becoming a partner. This adds a
-- lightweight invite-link path for the "no account yet" case: the owner
-- approving still works instantly when an account already exists
-- (unchanged, approve_partner_application below), but otherwise issues a
-- shareable link. The invited person signs up for a brand-new, bare
-- Supabase Auth account (never through create_tenant/create_family_tenant
-- -- no tenant is ever created by this), then accept_partner_invite links
-- that account straight to the partners row. No SMTP-on-Supabase-project
-- dependency, same reasoning as 0025 -- though the link is also emailed
-- via the app's existing Resend channel (notifyPartnerOfInvite), unlike
-- staff invites which are owner-shared manually.
-- ============================================================================

create table partner_invites (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references partner_applications (id) on delete cascade,
  email text not null,
  desired_username text not null,
  referral_code text not null,
  payout_method text not null default 'wio_swift' check (payout_method in ('wise', 'payoneer', 'wio_swift')),
  token_hash text not null unique,
  invited_by uuid not null references auth.users (id),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'expired')),
  accepted_by uuid references auth.users (id),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days')
);

create index partner_invites_application_id_idx on partner_invites (application_id);

comment on column partner_invites.token_hash is
  'sha256 of the token embedded in the invite link. The raw token is never stored -- same trust model as staff_invites.token_hash.';

alter table partner_invites enable row level security;

create policy partner_invites_owner_all on partner_invites
  for all using (is_platform_owner()) with check (is_platform_owner());

-- No public select policy: the token itself is the authorization for an
-- unauthenticated visitor, served only via get_partner_invite_info()
-- below -- same trust model as get_staff_invite_info / get_consent_request_info.

-- ---------------------------------------------------------------------------
-- Owner-only: true if any Supabase Auth account already exists for this
-- email, so the approve action can pick the fast path (instant
-- approve_partner_application) vs. the invite-link path.
-- ---------------------------------------------------------------------------
create or replace function partner_applicant_account_exists(email_in text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  return exists (select 1 from auth.users where lower(email) = lower(email_in));
end;
$$;

revoke all on function partner_applicant_account_exists(text) from public, anon;
grant execute on function partner_applicant_account_exists(text) to authenticated;

-- ---------------------------------------------------------------------------
-- get_partner_invite_info: lets the public (anon) accept page show enough
-- to render the form before the invited person has an account. Same
-- trust model as get_staff_invite_info -- the token is the authorization.
-- ---------------------------------------------------------------------------
create type partner_invite_lookup_result as (
  found boolean,
  email text,
  desired_username text,
  referral_code text,
  status text
);

create or replace function get_partner_invite_info(raw_token text)
returns partner_invite_lookup_result
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  inv partner_invites%rowtype;
  result partner_invite_lookup_result;
begin
  select * into inv from partner_invites
  where token_hash = encode(digest(raw_token, 'sha256'), 'hex');

  if inv.id is null or inv.expires_at < now() then
    result.found := false;
    return result;
  end if;

  result.found := true;
  result.email := inv.email;
  result.desired_username := inv.desired_username;
  result.referral_code := inv.referral_code;
  result.status := inv.status;
  return result;
end;
$$;

grant execute on function get_partner_invite_info(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- create_partner_invite: owner-only. Re-validates the application is
-- still pending and that there's no already-active invite for it (the
-- approve action already checked referral code/username availability
-- before calling this, same defense-in-depth pattern as
-- approve_partner_application itself).
-- ---------------------------------------------------------------------------
create or replace function create_partner_invite(
  application_id_in uuid,
  token_hash_in text,
  referral_code_in text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  app partner_applications%rowtype;
  new_id uuid;
  normalized_code text;
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  select * into app from partner_applications where id = application_id_in for update;
  if app.id is null then
    raise exception 'Application not found';
  end if;
  if app.status <> 'pending' then
    raise exception 'This application has already been reviewed';
  end if;

  if exists (
    select 1 from partner_invites
    where application_id = application_id_in and status = 'pending' and expires_at > now()
  ) then
    raise exception 'An invite has already been sent for this application and has not expired yet';
  end if;

  normalized_code := nullif(upper(btrim(referral_code_in)), '');
  if normalized_code is null then
    raise exception 'A referral code is required';
  end if;

  insert into partner_invites (application_id, email, desired_username, referral_code, payout_method, token_hash, invited_by)
  values (
    application_id_in, app.email, app.desired_username, normalized_code,
    coalesce(app.payout_method, 'wio_swift'), token_hash_in, auth.uid()
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function create_partner_invite(uuid, text, text) from public, anon;
grant execute on function create_partner_invite(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- accept_partner_invite: called right after the invited person signs up
-- (auth.signUp) for their own brand-new Supabase Auth account -- never
-- calls create_tenant/create_family_tenant, so becoming a partner never
-- creates a family/nursery tenant.
-- ---------------------------------------------------------------------------
create or replace function accept_partner_invite(raw_token text, full_name text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  inv partner_invites%rowtype;
  invite_email text;
  account_email text;
  new_partner_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Must be authenticated to accept an invite';
  end if;

  select * into inv from partner_invites
  where token_hash = encode(digest(raw_token, 'sha256'), 'hex')
  for update;

  if inv.id is null then
    raise exception 'This invite link is invalid.';
  end if;

  if inv.status <> 'pending' then
    raise exception 'This invite has already been used.';
  end if;

  if inv.expires_at < now() then
    raise exception 'This invite link has expired.';
  end if;

  invite_email := lower(inv.email);
  select lower(email) into account_email from auth.users where id = auth.uid();
  if account_email is distinct from invite_email then
    raise exception 'This invite was issued to a different email address.';
  end if;

  insert into partners (id, application_id, username, display_name, referral_code, payout_method, approved_by)
  values (auth.uid(), inv.application_id, inv.desired_username, full_name, inv.referral_code, inv.payout_method, inv.invited_by)
  returning id into new_partner_id;

  update partner_applications
  set status = 'approved', reviewed_by = inv.invited_by, reviewed_at = now(), created_partner_id = new_partner_id
  where id = inv.application_id;

  update partner_invites
  set status = 'accepted', accepted_by = auth.uid(), accepted_at = now()
  where id = inv.id;

  return new_partner_id;
end;
$$;

grant execute on function accept_partner_invite(text, text) to authenticated;
