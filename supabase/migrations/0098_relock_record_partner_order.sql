-- ============================================================================
-- 0098_relock_record_partner_order.sql
-- Same bug class as 0096 (orphaned create_story overload), but this one
-- is a live privilege-escalation hole, not just a dead-code/ambiguity
-- issue -- found while cleaning up the overload itself.
--
-- 0063_partner_portal.sql's original record_partner_order (11 params,
-- no livemode) was explicitly locked down:
--   revoke all on function record_partner_order(...) from public, anon, authenticated;
--   -- Intentionally granted to no client role -- only the service-role
--   -- connection (which bypasses grants/RLS entirely) calls this.
--
-- 0092_stripe_livemode_and_fee_sync.sql added a `livemode_in boolean
-- default false` parameter via `create or replace function
-- record_partner_order(...12 params...)`. Because Postgres function
-- identity includes the full parameter list, this did NOT replace the
-- 11-param function -- it created a brand-new second overload, which
-- (same as any newly created function) got Postgres's DEFAULT
-- privileges: EXECUTE granted to PUBLIC. 0092 revoked-and-regranted
-- correctly for the sibling accrue_sadaqah() and create_partner_payout_batch()
-- changes right next to this one, but the equivalent revoke statement
-- for record_partner_order's new overload was missing.
--
-- Net effect, live in production since 0092 shipped: ANY authenticated
-- user, and even an anonymous/unauthenticated client, could call
-- record_partner_order() directly via PostgREST RPC and insert an
-- arbitrary partner_orders row -- including an arbitrary commission_rate,
-- since the function trusts commission_rate_in from the caller rather
-- than computing it server-side. This is a real financial-fraud vector
-- (fabricated partner commission), not merely a test-ambiguity issue.
--
-- Checked the live partner_orders table before writing this fix: every
-- existing row uses commission_rate 0.12 or 0.06 (the legitimate rates)
-- and a dedupe_key of the seeded "demo-dedupe-*" pattern (not a real
-- Stripe-derived "checkout:"/"invoice:" key) -- consistent with seed/demo
-- data, not exploitation. No evidence this hole was ever actually used.
--
-- Fixed by dropping the dead 11-param overload (nothing calls it -- the
-- webhook always passes all 12 named args) and re-revoking on the
-- 12-param overload that's actually live. Also drops accrue_sadaqah's
-- equivalent dead 3-param overload from the same 0092 migration, while
-- in this code path -- that one was already correctly locked down (no
-- privilege exposure there), just dead code left behind the same way.
-- ============================================================================

drop function if exists record_partner_order(
  uuid, uuid, text, text, integer, integer, text, numeric, text, text, text, text
);

revoke all on function record_partner_order(
  uuid, uuid, text, text, integer, integer, text, numeric, text, text, text, text, boolean
) from public, anon, authenticated;
-- Intentionally granted to no client role, same as 0063 -- only the
-- service-role connection (which bypasses grants/RLS entirely) calls
-- this from the Stripe webhook handler.

drop function if exists accrue_sadaqah(text, text, uuid);
