-- ============================================================================
-- 0117_offer_countdown_48h.sql
-- Extends the offer_countdowns window from 24h to 48h, unified across
-- both offer types (founding_phase and partner_post_founding).
--
-- The actual hardcoded duration lives on offer_countdowns.expires_at's
-- column DEFAULT (migration 0115), not inside start_offer_countdown()'s
-- body -- that function never references an interval directly; it
-- relies entirely on this column default when it inserts a new row.
-- Confirmed via `select count(*) from offer_countdowns` before writing
-- this that no rows exist yet, so there is nothing to backfill -- this
-- only changes the default applied to future countdowns. Does not touch
-- the already-applied 0115/0116 migrations in place.
-- ============================================================================

alter table offer_countdowns
  alter column expires_at set default (now() + interval '48 hours');
