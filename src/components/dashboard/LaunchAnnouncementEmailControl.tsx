'use client';

import { useState } from 'react';
import { sendLaunchAnnouncementEmailAction } from '@/lib/actions/owner-launch-announcement';

/**
 * One-click "we're officially live" email to every registered tenant
 * (family or nursery) that isn't already an active subscriber -- mirrors
 * PlanClaimLaunchEmailControl/FoundingMemberLaunchEmailControl, but
 * covers the broadest audience of the three: every tenant, not just
 * plan_claims claimants or founding_member_discount tenants. A two-step
 * confirm (arm, then send) avoids a stray click emailing everyone by
 * accident.
 */
export function LaunchAnnouncementEmailControl({
  pendingCount,
  alreadySentCount,
}: {
  /** Not already subscribed, not yet emailed. */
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
    const result = await sendLaunchAnnouncementEmailAction();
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
      <p className="text-sm font-medium text-ink-800">Send launch announcement to every registered user</p>
      <p className="mt-1 text-xs text-ink-500">
        {remaining} waiting to hear we&apos;ve launched ({sentCount} already emailed). Covers every family and
        nursery tenant, with or without a plan or claim -- broader than the Founding Member and plan-claimant
        launch emails -- and links straight to /dashboard/billing. Trigger this once, right when billing truly
        goes live -- not before.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleSend}
          disabled={pending || remaining === 0}
          className="focus-ring rounded-lg bg-lagoon-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-40"
        >
          {pending ? 'Sending…' : armed ? `Click again to confirm sending to ${remaining}` : 'Send launch email'}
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
