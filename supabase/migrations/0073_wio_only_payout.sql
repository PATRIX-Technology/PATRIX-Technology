-- Wio (UAE, multi-currency incl. USD, SWIFT) is the only partner payout
-- method going forward (founder decision) -- Wise and Payoneer are
-- dropped, not just hidden in the UI. No existing partners or
-- applications use either value, so this tightens the constraint with
-- no data migration needed.

alter table partner_applications drop constraint partner_applications_payout_method_check;
alter table partner_applications add constraint partner_applications_payout_method_check
  check (payout_method in ('wio_swift'));

alter table partners drop constraint partners_payout_method_check;
alter table partners add constraint partners_payout_method_check
  check (payout_method in ('wio_swift'));
