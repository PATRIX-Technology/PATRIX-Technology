-- ============================================================================
-- 0051_founding_member_waitlist_name.sql
-- Captures a name alongside the email/WhatsApp number already collected on
-- the Founding Member waitlist (migration 0049), for the founder to
-- actually address people by when the program's 40% launch discount goes
-- out to the waitlist. Nullable, same as whatsapp_number -- "required" is
-- enforced at the form/action layer (src/lib/actions/founding-member.ts),
-- not the database, consistent with how email itself is validated there
-- rather than with a DB constraint.
-- ============================================================================

alter table founding_member_waitlist add column name text;
