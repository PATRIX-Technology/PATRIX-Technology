-- Adds a parallel Live-mode price ID column alongside each existing
-- test-mode price ID column, instead of overwriting the test IDs at
-- go-live as the stripe_live_prices checklist item previously assumed.
--
-- Why: staging.ownlystories.com and ownlystories.com currently share this
-- one Supabase project/table (see docs/DECISIONS.md -- Supabase isolation
-- is a separate, later step). If go-live overwrote stripe_price_id_monthly/
-- annual with Live IDs in place, staging's checkout (still running a
-- Stripe test secret key) would start requesting a Live-mode price ID a
-- test key can never see -- Stripe's test and live catalogs are fully
-- separate. Keeping both columns lets the checkout routes pick the right
-- one per-deployment via isStripeLiveMode(), so staging stays on its
-- existing test IDs permanently and production's go-live only ever fills
-- in the new *_live columns.
alter table plans
  add column stripe_price_id_monthly_live text,
  add column stripe_price_id_annual_live text;

alter table single_story_pricing
  add column stripe_price_id_live text;
