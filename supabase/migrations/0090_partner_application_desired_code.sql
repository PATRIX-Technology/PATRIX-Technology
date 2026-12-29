-- Lets a partner applicant suggest their own referral code on /partner/apply
-- instead of waiting for the owner to pick one blind. Purely advisory: the
-- owner's input in the Partners tab is pre-filled with this value but stays
-- freely editable, and approve_partner_application (0063) still takes
-- whatever code the owner actually submits at approval time -- this column
-- never writes to partners.referral_code directly.
alter table partner_applications add column desired_referral_code text;

comment on column partner_applications.desired_referral_code is
  'Optional code the applicant typed on /partner/apply, pre-filling (not binding) the owner''s referral-code input when approving.';
