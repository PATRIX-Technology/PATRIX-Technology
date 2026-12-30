-- Both partners.username and partners.referral_code are `unique` (0063),
-- but neither desired_username nor desired_referral_code on
-- partner_applications (0090) was ever checked against that at apply
-- time -- an applicant could type a username or code already in use by
-- an existing partner, hear nothing about it, and only surface the
-- collision weeks later as a bare Postgres unique-violation when the
-- owner clicks Approve (and, for username specifically, approval has no
-- input to fix it with at all -- only the referral code field is
-- editable there). These two functions let the public /partner/apply
-- form check availability up front and tell the applicant immediately.
-- Genuinely public-by-design (same category as get_founding_member_status,
-- get_staff_invite_info -- see 0100's own comment on that list): grant to
-- anon explicitly, since /partner/apply has no sign-in requirement.
create or replace function partner_username_available(username_in text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select not exists (
    select 1 from partners where username = lower(btrim(username_in))
  );
$$;

revoke all on function partner_username_available(text) from public;
grant execute on function partner_username_available(text) to anon, authenticated;

create or replace function partner_referral_code_available(code_in text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select not exists (
    select 1 from partners where referral_code = upper(btrim(code_in))
  );
$$;

revoke all on function partner_referral_code_available(text) from public;
grant execute on function partner_referral_code_available(text) to anon, authenticated;
