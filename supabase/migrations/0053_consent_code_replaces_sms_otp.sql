-- ============================================================================
-- 0053_consent_code_replaces_sms_otp.sql
-- Replaces migration 0036's SMS-OTP step for photo-scoped consent with a
-- WhatsApp-relayed verification code, so the photo-consent trust boundary
-- no longer depends on a Twilio/SMS provider being configured in Supabase
-- (see docs/DECISIONS.md "Photo consent: WhatsApp-relayed code replaces
-- SMS OTP").
--
-- Same shape as before: a photo-scoped request can't be granted/declined
-- until a code is verified. The difference is where the code comes from --
-- instead of Supabase Auth texting it to the phone on file, the app
-- generates it at request time, shows it to staff alongside the consent
-- link, and staff relay both to the parent themselves (WhatsApp, in
-- person, however they already share the link). The parent typing it back
-- in is still a genuine out-of-band check: a forwarded link or screenshot
-- alone doesn't carry a code staff spoke/typed separately.
-- ============================================================================

alter table consent_requests
  add column consent_code_hash text;

-- ---------------------------------------------------------------------------
-- get_consent_request_info: otp_required/otp_verified now reflect whether
-- a code was generated for this request, not whether a phone number is on
-- file (parent_phone is still collected and still shown masked, purely for
-- display/audit -- it no longer drives any SMS send).
-- ---------------------------------------------------------------------------
create or replace function get_consent_request_info(raw_token text)
returns consent_lookup_result
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  req consent_requests%rowtype;
  result consent_lookup_result;
  requires_photo boolean;
begin
  select * into req from consent_requests
  where token_hash = encode(digest(raw_token, 'sha256'), 'hex');

  if req.id is null then
    result.found := false;
    return result;
  end if;

  requires_photo := coalesce((req.scope->>'photo')::boolean, false);

  select c.first_name, t.name, req.status, req.expires_at,
         requires_photo, true,
         (requires_photo and req.consent_code_hash is not null),
         (req.otp_verified_at is not null),
         case when req.parent_phone is not null
           then repeat('*', greatest(length(req.parent_phone) - 2, 0)) || right(req.parent_phone, 2)
           else null end
  into result.child_first_name, result.organisation_name, result.status,
       result.expires_at, result.requests_photo, result.found,
       result.otp_required, result.otp_verified, result.parent_phone_masked
  from children c
  join tenants t on t.id = c.tenant_id
  where c.id = req.child_id;

  return result;
end;
$$;

grant execute on function get_consent_request_info(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- verify_consent_code: checks the parent-entered code against the hash
-- stored at request-creation time, and marks the request verified on a
-- match -- combining what used to be two steps (verifyOtp + a separate
-- mark_consent_otp_verified call) into one, since there's no Supabase Auth
-- session involved anymore to verify first.
-- ---------------------------------------------------------------------------
create or replace function verify_consent_code(raw_token text, code text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  req consent_requests%rowtype;
begin
  select * into req from consent_requests
  where token_hash = encode(digest(raw_token, 'sha256'), 'hex')
  for update;

  if req.id is null or req.status <> 'pending' or req.expires_at < now() then
    return false;
  end if;
  if req.consent_code_hash is null then
    return false;
  end if;
  if req.consent_code_hash <> encode(digest(code, 'sha256'), 'hex') then
    return false;
  end if;

  update consent_requests set otp_verified_at = now() where id = req.id;
  return true;
end;
$$;

grant execute on function verify_consent_code(text, text) to anon, authenticated;

-- send_consent_otp_target and mark_consent_otp_verified were only ever
-- called from the SMS-OTP flow this migration replaces -- verify_consent_code
-- above does both jobs (lookup + mark) in one call now that there's no
-- Supabase Auth phone session to verify first.
drop function if exists send_consent_otp_target(text);
drop function if exists mark_consent_otp_verified(text);

-- respond_to_consent is untouched: it already gates on otp_verified_at,
-- which verify_consent_code now sets instead of the old SMS flow.
