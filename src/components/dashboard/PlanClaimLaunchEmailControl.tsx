'use client';

import { useState } from 'react';
import { sendPlanClaimLaunchEmailAction } from '@/lib/actions/owner-plan-claims';

/**
 * One-click "we're live, activate your plan" email to every plan_claims
 * claimant who hasn't subscribed yet -- mirrors
 * FoundingMemberLaunchEmailControl, but covers the broader plan_claims
 * audience (founding members and post-cap/partner claimants alike). A
 * two-step confirm (arm, then send) avoids a stray click emailing
 * everyone by accident.
 */
export function PlanClaimLaunchEmailControl({
  pendingCount,
  alreadySentCount,
}: {
  /** Claimed a plan, not yet subscribed, not yet emailed. */
  pendingCount: number;
  /** Already emailed in an earlier send. */
  alreadySentCount: number;
}) {
  const [armed, setArmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [sentCount, setSentCount] = useState(alreadySentCount);
  const [remaining, setRemaining] = useState(pendingCount);

  async function handleSend() {
    if (!armed) {
      setArmed(true);
      return;
    }
    setPending(true);
    setFeedback(null);
    const result = await sendPlanClaimLaunchEmailAction();
    setPending(false);
    setArmed(false);
    if ('error' in result && result.error) {
      setFeedback({ tone: 'error', text: result.error });
      return;
    }
    setSentCount((count) => count + (result.sent ?? 0));
    setRemaining(0);
    setFeedback({ tone: 'ok', text: result.message ?? 'Sent.' });
  }

  return (
    <div className="mt-4 rounded-xl border border-[rgb(var(--color-border))] p-4">
      <p className="text-sm font-medium text-ink-800">Send go-live email to every plan claimant</p>
      <p className="mt-1 text-xs text-ink-500">
        {remaining} waiting to hear real billing is live ({sentCount} already emailed). Covers every PlanClaimCard
        claim -- founding members and post-cap/partner claimants alike -- and links straight to
        /dashboard/billing. Trigger this once, right when billing truly goes live -- not before.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleSend}
          disabled={pending || remaining === 0}
          className="focus-ring rounded-lg bg-lagoon-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-40"
        >
          {pending ? 'Sending…' : armed ? `Click again to confirm sending to ${remaining}` : 'Send go-live email'}
        </button>
        {armed && !pending && (
          <button
            type="button"
            onClick={() => setArmed(false)}
            className="focus-ring text-xs text-ink-500 underline"
          >
            Cancel
          </button>
        )}

        {feedback && (
          <span className={`text-xs ${feedback.tone === 'error' ? 'text-coral-400' : 'text-lagoon-400'}`}>
            {feedback.text}
          </span>
        )}
      </div>
    </div>
  );
}
