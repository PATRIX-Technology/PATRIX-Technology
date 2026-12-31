import { NextResponse } from 'next/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { runRetentionSweepOnce } from '@/lib/jobs/retention';
import { isCronRequestAuthorized, identifyCronCaller } from '@/lib/domain/cron';

export const runtime = 'nodejs';
// 300 is the Node.js ceiling on Vercel Pro (no Fluid Compute); raised from
// the Hobby-era 60 now that the project is on Pro — see docs/DECISIONS.md
// "maxDuration must not exceed the Hobby ceiling" and its Pro-upgrade
// follow-up entry.
export const maxDuration = 300;

/**
 * Scheduled entry point for enforcing tenants.data_retention_days — see
 * src/lib/jobs/retention.ts for why this exists. Hit daily by
 * .github/workflows/retention-sweep-cron.yml with CRON_SECRET, same
 * pattern as /api/cron/worker.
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
    const result = await runRetentionSweepOnce(supabase);
    console.log(`[cron] job=retention-sweep caller=${caller} status=success`);
    return NextResponse.json(result);
  } catch (err) {
    console.log(`[cron] job=retention-sweep caller=${caller} status=failure`);
    throw err;
  }
}
