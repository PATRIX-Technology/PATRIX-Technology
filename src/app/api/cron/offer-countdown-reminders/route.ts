import { NextResponse } from 'next/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { runOfferCountdownRemindersOnce } from '@/lib/jobs/offer-countdown-reminders';
import { isCronRequestAuthorized, identifyCronCaller } from '@/lib/domain/cron';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * Scheduled entry point for the single automated reminder email on a
 * real, DB-persisted offer countdown (offer_countdowns, migration
 * 0115) -- see src/lib/jobs/offer-countdown-reminders.ts. Hit hourly by
 * .github/workflows/offer-countdown-reminders-cron.yml with CRON_SECRET,
 * same pattern as /api/cron/retention-sweep.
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
  const supabase = createSupabaseServiceRoleClient();
  try {
    const result = await runOfferCountdownRemindersOnce(supabase);
    console.log(`[cron] job=offer-countdown-reminders caller=${caller} status=success`);
    return NextResponse.json(result);
  } catch (err) {
    console.log(`[cron] job=offer-countdown-reminders caller=${caller} status=failure`);
    throw err;
  }
}
