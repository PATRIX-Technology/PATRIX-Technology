-- ============================================================================
-- 0099_consent_code_lockout.sql
-- verify_consent_code() (0053) has EXECUTE granted to anon by design (the
-- WhatsApp-relayed consent flow is unauthenticated) and had NO brute-force
-- protection inside the function itself -- the only defense was the
-- calling Next.js server action's rate limit (src/lib/actions/
-- consent-public.ts, 10 attempts/10min per IP+token). Since Supabase's
-- anon key is public by design, anyone holding a consent link's raw_token
-- could call POST /rest/v1/rpc/verify_consent_code directly against the
-- live REST endpoint, bypassing the app-layer limiter entirely, and
-- brute-force the 6-digit code (~20 bits, generateConsentCode()) with
-- zero throttling at the database layer.
--
-- Fixed by moving the real lockout into the database, where it can't be
-- bypassed by calling the RPC directly: 5 wrong attempts locks that
-- request's code for 15 minutes. The app-layer rate limit stays as
-- defense-in-depth; this is the layer that actually matters.
-- ============================================================================

alter table consent_requests
  add column consent_code_attempts integer not null default 0,
  add column consent_code_locked_until timestamptz;

comment on column consent_requests.consent_code_attempts is
  'Wrong verify_consent_code() guesses since the last successful verification or lockout reset. Reset to 0 on a correct code or once a lockout window elapses.';
comment on column consent_requests.consent_code_locked_until is
  'Set once consent_code_attempts reaches the lockout threshold inside verify_consent_code() -- the code is rejected unconditionally until this passes, regardless of whether the guess was actually correct.';

create or replace function verify_consent_code(raw_token text, code text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  req consent_requests%rowtype;
  max_attempts constant integer := 5;
  lockout_duration constant interval := interval '15 minutes';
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

  -- Still inside an active lockout window -- reject without even
  -- comparing the hash, and without consuming another attempt (the
  -- attempt that caused the lockout already did).
  if req.consent_code_locked_until is not null and req.consent_code_locked_until > now() then
    return false;
  end if;

  if req.consent_code_hash <> encode(digest(code, 'sha256'), 'hex') then
    if req.consent_code_attempts + 1 >= max_attempts then
      update consent_requests
      set consent_code_attempts = 0,
          consent_code_locked_until = now() + lockout_duration
      where id = req.id;
    else
      update consent_requests
      set consent_code_attempts = req.consent_code_attempts + 1
      where id = req.id;
    end if;
    return false;
  end if;

  update consent_requests
  set otp_verified_at = now(),
      consent_code_attempts = 0,
      consent_code_locked_until = null
  where id = req.id;
  return true;
end;
$$;
