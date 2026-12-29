-- Go-Live checklist addition: verifying the first production cron run
-- after cutover to Live Stripe keys/STRIPE_MODE=live (see 0092 for the
-- livemode isolation and fee-sync work this verifies). No Stripe
-- client/webhook/database logic changes here -- copy lives in
-- src/messages/*.json keyed by id, same as every other checklist item.
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('stripe_fee_sync_first_prod_run_verified', 'stripe_cutover', 'pending', null)
on conflict (id) do nothing;
