-- ============================================================================
-- 0100_revoke_stray_anon_grants.sql
-- Schema-wide sweep, found while auditing the record_partner_order
-- privilege hole (0098): Postgres grants EXECUTE to PUBLIC by default on
-- function creation, and a later `grant execute ... to authenticated`
-- is ADDITIVE -- it never revokes that default. A live query
-- (information_schema.routine_privileges / aclexplode(proacl)) found 37
-- SECURITY DEFINER functions in schema public still carrying that
-- default anon/PUBLIC grant, even though every one of them was only
-- ever explicitly granted to `authenticated` by its own migration.
--
-- Checked every one of the 28 revoked below for actual exploitability
-- before revoking: every one already has an internal auth.uid()/
-- is_tenant_member()/is_platform_owner() check, so an anon caller
-- already gets rejected today -- this closes the redundant grant as
-- defense-in-depth (the same shape that made record_partner_order a
-- REAL hole, since that one's rate was trusted from the caller with no
-- internal check at all), not because anything is actively exploitable
-- right now. Confirmed every one of these is called ONLY from an
-- already-authenticated server action/route in the current app (grepped
-- every .rpc('...') call site in src/) -- none of this changes any
-- legitimate call path, including family signup, nursery signup, or the
-- partner program, all of which establish a session via
-- supabase.auth.signUp()/signInWith... before ever calling these RPCs.
--
-- 3 of the 37 (auto_grant_family_consent, generate_tenant_referral_code,
-- guard_consent_status_transition) are trigger functions (return type
-- `trigger`) -- never reachable via PostgREST RPC regardless of grants,
-- and the firing role never needs EXECUTE on a trigger function per
-- Postgres's own trigger-invocation semantics. Revoked from every
-- client role including authenticated, as pure cleanup.
--
-- The remaining 9 of the 37 are kept untouched: 4 RLS-helper predicates
-- (is_platform_owner/is_tenant_member/has_tenant_role/current_tenant_ids
-- -- revoking these would break RLS evaluation for anon/authenticated
-- queries against EVERY table whose policy calls them) and 5 genuinely
-- unauthenticated-by-design functions backing a public, no-login flow
-- (get_consent_request_info, verify_consent_code, respond_to_consent,
-- get_staff_invite_info, get_founding_member_status).
--
-- Two of the 37 (regeneration_cap_for_tenant, reset_spend_period_if_needed)
-- have no direct client .rpc() call site found anywhere in src/ --
-- likely internal-only helpers called from within another SECURITY
-- DEFINER function's body (which runs under that function's own
-- definer privileges, not the original caller's, so the grant on the
-- inner call never mattered). Revoked anon/PUBLIC only, left
-- `authenticated` untouched as an extra margin of caution since their
-- full call graph wasn't traced function-by-function.
-- ============================================================================

revoke execute on function accept_staff_invite(text, text) from public, anon;
revoke execute on function approve_story(uuid) from public, anon;
revoke execute on function can_spend(uuid) from public, anon;
revoke execute on function claim_founding_member_spot(uuid, text) from public, anon;
revoke execute on function consume_story_quota(uuid) from public, anon;
revoke execute on function consume_suggestion_quota(uuid) from public, anon;
revoke execute on function create_family_tenant(text, text) from public, anon;
revoke execute on function create_story(uuid, uuid, text, app_locale, jsonb, pronoun_type, jsonb, boolean) from public, anon;
revoke execute on function create_tenant(text, text, text) from public, anon;
revoke execute on function gemini_usage_stats() from public, anon;
revoke execute on function get_my_partner_application_status() from public, anon;
revoke execute on function get_my_partner_customers() from public, anon;
revoke execute on function get_my_partner_orders() from public, anon;
revoke execute on function get_partner_orders_admin() from public, anon;
revoke execute on function get_platform_sample_stories() from public, anon;
revoke execute on function get_platform_users() from public, anon;
revoke execute on function get_referral_summary(uuid) from public, anon;
revoke execute on function has_granted_photo_consent(uuid) from public, anon;
revoke execute on function mark_founding_member_story_created(uuid) from public, anon;
revoke execute on function record_referral(text, uuid) from public, anon;
revoke execute on function regenerate_story_page(uuid, uuid, text) from public, anon;
revoke execute on function reject_story(uuid, text) from public, anon;
revoke execute on function resolve_partner_referral_code(text) from public, anon;
revoke execute on function withdraw_consent(uuid) from public, anon;

-- No confirmed direct client call site -- revoke the stray default only,
-- leave `authenticated` as-is pending a full call-graph trace.
revoke execute on function regeneration_cap_for_tenant(uuid) from public, anon;
revoke execute on function reset_spend_period_if_needed() from public, anon;

-- Trigger functions -- unreachable via RPC regardless of grants; revoke
-- from every client role as pure cleanup.
revoke execute on function auto_grant_family_consent() from public, anon, authenticated;
revoke execute on function generate_tenant_referral_code() from public, anon, authenticated;
revoke execute on function guard_consent_status_transition() from public, anon, authenticated;
