import { NextResponse } from 'next/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { getStripeClient } from '@/lib/billing/stripe';
import { syncStripeFees } from '@/lib/billing/stripe-fee-sync';
import { isCronRequestAuthorized, identifyCronCaller } from '@/lib/domain/cron';
import { flags } from '@/lib/flags';

export const runtime = 'nodejs';
// 300 is the Node.js ceiling on Vercel Pro (no Fluid Compute) -- see
// docs/DECISIONS.md "maxDuration must not exceed the Hobby ceiling" and
// its Pro-upgrade follow-up entry. This job's own transaction fetch is
// bounded well below that by stripe-fee-sync.ts's own pagination cap.
export const maxDuration = 300;

/**
 * Scheduled entry point for syncing real Stripe processing/dispute fees
 * into stripe_fee_sync_entries -- see src/lib/billing/stripe-fee-sync.ts
 * and docs/DECISIONS.md "Automated Stripe fee sync". Hit by
 * .github/workflows/stripe-fee-sync-cron.yml with CRON_SECRET, same
 * pattern as /api/cron/worker and /api/cron/retention-sweep -- reuses
 * the same repository secrets, nothing new to configure.
 *
 * Skips (200, not an error) rather than failing whenever billing isn't
 * configured on this deployment yet -- same "fails harmlessly" stance
 * every other cron here takes toward its own missing prerequisites,
 * since Production currently has no Stripe keys at all by design (see
 * docs/NEEDS_FROM_ME.md).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 500 });
  }
  if (!isCronRequestAuthorized(request.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const caller = identifyCronCaller(request.headers.get('user-agent'));

  if (!flags.billing || !process.env.STRIPE_SECRET_KEY) {
    console.log(`[cron] job=stripe-fee-sync caller=${caller} status=success`);
    return NextResponse.json({ skipped: true, reason: 'Billing is not configured on this deployment.' });
  }

  const stripe = getStripeClient();
  const serviceClient = createSupabaseServiceRoleClient();
  try {
    const result = await syncStripeFees(stripe, serviceClient);
    console.log(`[cron] job=stripe-fee-sync caller=${caller} status=success`);
    return NextResponse.json(result);
  } catch (err) {
    console.log(`[cron] job=stripe-fee-sync caller=${caller} status=failure`);
    throw err;
  }
}
