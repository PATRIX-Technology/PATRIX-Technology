-- ============================================================================
-- 0108_staging_billing_disabled.sql
--
-- Founder decision: staging.ownlystories.com is for testing non-billing
-- functionality only (story generation, UI, Supabase, Resend) -- it no
-- longer carries any Stripe configuration at all. FEATURE_BILLING is set
-- to "off" for the staging git branch in Vercel, and STRIPE_SECRET_KEY /
-- STRIPE_WEBHOOK_SECRET / NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY / STRIPE_MODE
-- are intentionally left empty there (branch-scoped overrides of the
-- broader Preview-target values other preview branches, e.g. a Stripe
-- feature-preview branch, may still use). No code changes were needed --
-- every Stripe call site (src/lib/billing/stripe.ts's getStripeClient(),
-- every /api/billing/* route, /api/print-orders/checkout, and the
-- /api/cron/stripe-fee-sync cron) already gates on flags.billing before
-- touching Stripe, and the dashboard UI already renders a non-billing
-- fallback (PlanClaimCard / "Subscriptions aren't available yet") when
-- that flag is off.
--
-- This also corrects a now-stale claim in stripe_live_prices' own copy:
-- it previously said staging "must keep working on Stripe test mode
-- after this cutover" -- that's no longer true, since staging doesn't
-- exercise Stripe checkout at all anymore. The underlying reasoning (the
-- Live-mode price columns added in 0107 are parallel to, and never
-- overwrite, the existing test columns) still holds for any other
-- non-production branch that does test Stripe, so that part is kept.
-- ============================================================================

insert into go_live_checklist_items (id, section, status, completed_at) values
  ('staging_billing_disabled', 'stripe_cutover', 'done', now())
on conflict (id) do nothing;
