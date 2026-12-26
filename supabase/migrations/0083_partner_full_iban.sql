-- The owner asked to see a partner's full bank details directly in
-- /owner/partners so they can send a payout without a separate
-- back-and-forth with the partner for the account number. Previously
-- (0063) the app deliberately only kept the last 4 digits of the IBAN;
-- the partner-facing form (PartnerDashboard.tsx) truncated it client-side
-- before it ever reached the server. That truncation is now removed --
-- the partner's own form collects and stores the full IBAN under the
-- `iban` key (replacing `ibanLast4`) in the same payout_details jsonb
-- column. No schema change: payout_details is already jsonb with no
-- fixed shape, so this is purely an application-level change plus this
-- comment update. Still no card number or third-party credential, and
-- still gated by the same RLS as before: only the partner's own row
-- (self_select/self_update) and the platform owner (owner_all) can read
-- or write it.
comment on column partners.payout_details is
  'Routing info the partner typed into their own dashboard (account holder name, bank name, SWIFT/BIC, full IBAN for wio_swift; an email for other payout methods) -- never a bank password, card number, or API token. Full IBAN is intentionally stored (not just a last-4 hint) so the platform owner can send a payout directly from /owner/partners. Encrypted-at-rest by Supabase storage encryption; never logged; readable only by the partner''s own row (partners_self_select) or the platform owner (partners_owner_all).';
