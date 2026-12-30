-- ============================================================================
-- 0101_relock_partner_orders_write_grants.sql
-- partner_orders is a commission ledger, written only by
-- record_partner_order()/record_manual_partner_order() (SECURITY
-- DEFINER, service-role/owner-only). 0066_partner_orders_column_lockdown.sql
-- only ever revoked SELECT from anon/authenticated -- its stated,
-- narrow purpose was closing a read-side leak -- and never addressed
-- writes, so anon/authenticated still carry the blanket INSERT/UPDATE/
-- DELETE grant inherited from 0046's broad "grant ... on all tables in
-- schema public" statement. The only thing stopping a direct PostgREST
-- write today is that partner_orders happens to have zero write RLS
-- policies (default-deny) -- not an explicit revoke. Closing this
-- structurally rather than relying on "nobody wrote a permissive write
-- policy yet" -- the exact shape that made record_partner_order's own
-- grant gap (0098) a real hole.
-- ============================================================================

revoke insert, update, delete on partner_orders from anon, authenticated;
