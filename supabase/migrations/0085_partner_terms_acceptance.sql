-- Formalizes the Partner Program's commission/payout terms as an
-- in-app agreement (replacing a separate PDF contract for the
-- affiliate/commission-based launch) -- see the new /partner/terms
-- page and the required checkbox on /partner/apply.
--
-- partner_applications has no user_id (it's a public, pre-account
-- application -- see 0063_partner_portal.sql), so acceptance is
-- recorded directly on the row itself rather than in the
-- `legal_acceptances` table (which requires a real auth.users row),
-- same reasoning as that table's own user_id-scoped design just
-- applied to this unauthenticated form instead.
alter table partner_applications add column terms_accepted_at timestamptz;
alter table partner_applications add column terms_version text;

comment on column partner_applications.terms_accepted_at is
  'When the applicant checked "I agree to the Ownly Partner Terms" -- set server-side at submission, never client-trusted (see submitPartnerApplicationAction). Null would mean the required checkbox was somehow bypassed; the action itself refuses to insert a row without it.';
comment on column partner_applications.terms_version is
  'Which revision of /partner/terms was shown and accepted -- see PARTNER_TERMS_VERSION in src/lib/actions/partner-apply.ts, same versioning convention as LEGAL_TERMS_VERSION in src/lib/domain/legal.ts.';

-- Align the live payout-minimum config with the newly-published "$100
-- USD" minimum payout threshold in the Partner Terms (was $50 USD /
-- AED 184, an earlier placeholder). Both currency-specific thresholds
-- updated to their ~$100 equivalent so each individually matches;
-- note this does NOT yet combine a partner's AED- and USD-currency
-- orders into one single global pool before comparing against the
-- threshold -- payout batches are still created per-currency (see
-- create_partner_payout_batch, 0070) -- flagged separately as a
-- follow-up if a partner can ever actually earn in both currencies in
-- the same month.
update platform_finance_config set min_payout_usd_cents = 10000, min_payout_aed_minor = 36725;
