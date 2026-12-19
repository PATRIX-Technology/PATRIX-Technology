'use client';

import { useState } from 'react';
import { adminUpdateFoundingMemberProgramAction } from '@/lib/actions/owner-subscriptions';

/**
 * Lets the founder adjust the B2C Founding Member program's spot cap and
 * annual discount from /owner/subscriptions. Mirrors
 * TenantSubscriptionControl's pattern: the action's own return value
 * drives what's shown next, rather than relying on revalidatePath() (see
 * docs/DECISIONS.md "Owner subscriptions admin panel").
 */
export function FoundingMemberProgramControl({
  cap,
  created,
  reserved,
  discountPercent,
}: {
  cap: number;
  /** Spots actually used -- story_created_at is set (migration 0058).
   * This, not `reserved`, is what the public counter and the cap check
   * both count. */
  created: number;
  /** Total claims reserved so far, whether or not the story was created
   * yet -- always >= created. Shown alongside it so the founder can see
   * how many are still pending. */
  reserved: number;
  discountPercent: number;
}) {
  const [savedCap, setSavedCap] = useState(cap);
  const [savedDiscount, setSavedDiscount] = useState(discountPercent);
  const [capInput, setCapInput] = useState(String(cap));
  const [discountInput, setDiscountInput] = useState(String(discountPercent));
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const dirty = capInput !== String(savedCap) || discountInput !== String(savedDiscount);
  const remaining = Math.max(savedCap - created, 0);
  const pendingCreationCount = Math.max(reserved - created, 0);

  async function handleSave() {
    const nextCap = Number(capInput);
    const nextDiscount = Number(discountInput);
    setPending(true);
    setFeedback(null);
    const result = await adminUpdateFoundingMemberProgramAction(nextCap, nextDiscount);
    setPending(false);
    if ('error' in result) {
      setFeedback({ tone: 'error', text: result.error });
      return;
    }
    setSavedCap(result.cap);
    setSavedDiscount(result.discountPercent);
    setFeedback({ tone: 'ok', text: 'Saved.' });
  }

  return (
    <div className="mt-4 rounded-xl border border-[rgb(var(--color-border))] p-4">
      <p className="text-sm font-medium text-ink-800">Founding Member program (family accounts)</p>
      <p className="mt-1 text-xs text-ink-500">
        {created} of {savedCap} spots used (story actually created) — {remaining} remaining.{' '}
        {pendingCreationCount > 0 &&
          `${pendingCreationCount} more claimed but not created yet, so they don't count against the cap. `}
        Each spot grants 1 free personalized story + {savedDiscount}% off the first annual Family/Family Plus
        subscription. Once spots reach 0, new visitors are shown the waitlist instead.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-ink-600">
          Cap
          <input
            type="number"
            min={0}
            value={capInput}
            disabled={pending}
            onChange={(event) => setCapInput(event.target.value)}
            className="focus-ring w-20 rounded-lg border border-[rgb(var(--color-border))] bg-transparent px-2 py-1 text-xs text-ink-700"
          />
        </label>

        <label className="flex items-center gap-1.5 text-xs text-ink-600">
          Discount %
          <input
            type="number"
            min={1}
            max={99}
            value={discountInput}
            disabled={pending}
            onChange={(event) => setDiscountInput(event.target.value)}
            className="focus-ring w-16 rounded-lg border border-[rgb(var(--color-border))] bg-transparent px-2 py-1 text-xs text-ink-700"
          />
        </label>

        <button
          type="button"
          onClick={handleSave}
          disabled={pending || !dirty}
          className="focus-ring rounded-lg bg-lagoon-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-40"
        >
          {pending ? 'Saving…' : 'Save'}
        </button>

        {feedback && (
          <span className={`text-xs ${feedback.tone === 'error' ? 'text-coral-400' : 'text-lagoon-400'}`}>
            {feedback.text}
          </span>
        )}
      </div>
    </div>
  );
}
