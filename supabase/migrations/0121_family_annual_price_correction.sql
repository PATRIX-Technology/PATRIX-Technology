-- ============================================================================
-- 0121_family_annual_price_correction.sql
-- Corrects the family-plan annual prices to match the published price list
-- (docs/en/pricing.md, the landing page, and every other surface):
--   Family annual:       $135.00 -> $132.00   (= 12 x $11.00 monthly)
--   Family Plus annual:  $285.00 -> $264.00   (= 12 x $22.00 monthly)
--   Family annual (AED): AED 495.00 -> AED 480.00   (= 12 x AED 40.00 monthly)
--   Family Plus annual (AED): AED 1,045.00 -> AED 960.00 (= 12 x AED 80.00 monthly)
-- Monthly prices are unchanged. Annual now equals exactly 12x monthly for
-- every family tier -- there is no longer an annual-vs-monthly discount on
-- the base price itself (the "Save X%" annual badge must not render once
-- the computed savings is 0%); the only discounts left are the founding-
-- member/partner-code ones applied on top, which are computed live from
-- whatever price_annual_cents holds and need no further change here.
-- Nursery/Single Story prices are untouched -- not part of this correction.
-- ============================================================================

update plans set price_annual_cents = 13200 where key = 'family';
update plans set price_annual_cents = 26400 where key = 'family_plus';
update plans set price_annual_cents = 48000 where key = 'family_aed';
update plans set price_annual_cents = 96000 where key = 'family_plus_aed';
