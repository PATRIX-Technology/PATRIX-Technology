-- Adds two new Go-Live Checklist sections (same seed pattern as 0075/0081):
-- "post_incorporation" -- steps that only make sense once the trade
-- license actually exists (filling in the Partner Terms' deliberately
-- blank license-number placeholder, refreshing its "Last updated" date,
-- confirming Wio Bank payout/invoice behavior matches what the Terms
-- promise, and re-verifying attribution/stacking/clawback against the
-- live code) -- and "security_post_launch" -- a standing reminder to
-- rotate the highest-value API keys once real payments start flowing.
-- Item copy lives in src/messages/*.json keyed by id, same as every
-- other row in this table; this migration only inserts state.
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('post_incorp_license_number_placement', 'post_incorporation', 'pending', null),
  ('post_incorp_last_updated_refresh', 'post_incorporation', 'pending', null),
  ('post_incorp_wio_payout_invoice_alignment', 'post_incorporation', 'pending', null),
  ('post_incorp_attribution_stacking_clawback_verification', 'post_incorporation', 'pending', null),
  ('security_rotate_exposed_api_keys', 'security_post_launch', 'pending', null)
on conflict (id) do nothing;
