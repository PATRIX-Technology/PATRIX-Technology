'use client';

import { useState } from 'react';
import { sendFoundingMemberLaunchEmailAction } from '@/lib/actions/owner-founding-members';

/**
 * One-click "we're live, come subscribe" email to every Founding Member
 * who locked in the discount and hasn't subscribed yet -- built so the
 * founder can review the recipient count and trigger it manually at real
 * launch, rather than it firing automatically (per founder request). A
 * two-step confirm (arm, then send) avoids a stray click emailing
 * everyone by accident.
 */
export function FoundingMemberLaunchEmailControl({
  pendingCount,
  alreadySentCount,
}: {
  /** Locked in the discount, not yet subscribed, not yet emailed. */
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
    const result = await sendFoundingMemberLaunchEmailAction();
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
      <p className="text-sm font-medium text-ink-800">Send go-live email to founding members</p>
      <p className="mt-1 text-xs text-ink-500">
        {remaining} waiting to hear real billing is live ({sentCount} already emailed). States their exact
        locked-in rate and links straight to /dashboard/billing. Trigger this once, right when billing truly
        goes live -- not before.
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
