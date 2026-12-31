import { NextResponse } from 'next/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { runWorkerOnce } from '@/lib/jobs/worker';
import { isCronRequestAuthorized, identifyCronCaller } from '@/lib/domain/cron';

export const runtime = 'nodejs';
// 300 is the Node.js ceiling on Vercel Pro (no Fluid Compute). Was capped
// at 60 (the Hobby ceiling) until the Pro upgrade — see docs/DECISIONS.md
// "maxDuration must not exceed the Hobby ceiling" and its Pro-upgrade
// follow-up entry.
export const maxDuration = 300;

/**
 * Scheduled entry point for the story-generation job queue. A GitHub
 * Actions workflow (.github/workflows/story-worker-cron.yml) hits this
 * every 5 minutes with the CRON_SECRET below — set up because Vercel's
 * own native Cron restricts free/Hobby plans to once a day, which is
 * useless for this. kickStoryWorkerAction (a Server Action, called from
 * the browser by AutoRefresh while a story page is open) is the fast
 * path that normally drives the queue; this route is the safety net for
 * anything that gets orphaned in QUEUED/GENERATING status when nobody
 * has a story page open — including a job a previous invocation of
 * either path claimed but couldn't finish before its own deadline, see
 * runWorkerOnce's deadlineMs. See docs/DECISIONS.md "Defending against a
 * mid-generation function timeout".
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  // A missing secret used to fail OPEN (the `secret &&` short-circuit
  // skipped the check entirely), leaving this route unauthenticated —
  // anyone could trigger it. It's a required secret, not an optional
  // one: fail closed instead.
  if (!secret) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 500 });
  }
  if (!isCronRequestAuthorized(request.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const caller = identifyCronCaller(request.headers.get('user-agent'));
  const supabase = createSupabaseServiceRoleClient();
  try {
    // runWorkerOnce's own deadlineMs defaults to 30_000, tuned for
    // kickStoryWorkerAction's tight client-polled budget (see its docstring
    // in worker.ts) -- this route doesn't share that constraint since the
    // Vercel Pro upgrade raised its own maxDuration to 300 (see
    // docs/DECISIONS.md "Vercel Pro upgrade"), but it was still inheriting
    // the 30s default. 240_000 leaves a full minute of margin under this
    // route's 300s ceiling for claiming, uploads, and other latency beyond
    // the per-call GEMINI_REQUEST_TIMEOUT_MS/MODERATION_REQUEST_TIMEOUT_MS
    // caps (25s/15s each), whose combined worst case per page (40s) was
    // tighter than the old 30s wave deadline on its own -- see docs/DECISIONS.md
    // "Cron worker deadline raised to use its real Vercel Pro ceiling".
    const result = await runWorkerOnce(supabase, 50, 240_000);
    console.log(`[cron] job=worker caller=${caller} status=success`);
    return NextResponse.json(result);
  } catch (err) {
    console.log(`[cron] job=worker caller=${caller} status=failure`);
    throw err;
  }
}
