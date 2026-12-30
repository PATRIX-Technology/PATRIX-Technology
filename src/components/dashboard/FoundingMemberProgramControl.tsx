'use client';

import { useState } from 'react';
import { adminUpdateFoundingMemberProgramAction } from '@/lib/actions/owner-subscriptions';

/**
 * Lets the founder adjust the B2C Founding Member program's spot cap and
 * its three rates from /owner/subscriptions. Mirrors
 * TenantSubscriptionControl's pattern: the action's own return value
 * drives what's shown next, rather than relying on revalidatePath() (see
 * docs/DECISIONS.md "Owner subscriptions admin panel").
 */
export function FoundingMemberProgramControl({
  cap,
  created,
  reserved,
  discountPercent,
  monthlyDiscountPercent,
  standardDiscountPercent,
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
  /** A claimed spot's annual-billing rate. */
  discountPercent: number;
  /** A claimed spot's monthly-billing rate. */
  monthlyDiscountPercent: number;
  /** The standing rate everyone gets once the program closes (cap
   * reached), whether or not they ever claimed a spot. 0 disables it. */
  standardDiscountPercent: number;
}) {
  const [savedCap, setSavedCap] = useState(cap);
  const [savedDiscount, setSavedDiscount] = useState(discountPercent);
  const [savedMonthlyDiscount, setSavedMonthlyDiscount] = useState(monthlyDiscountPercent);
  const [savedStandardDiscount, setSavedStandardDiscount] = useState(standardDiscountPercent);
  const [capInput, setCapInput] = useState(String(cap));
  const [discountInput, setDiscountInput] = useState(String(discountPercent));
  const [monthlyDiscountInput, setMonthlyDiscountInput] = useState(String(monthlyDiscountPercent));
  const [standardDiscountInput, setStandardDiscountInput] = useState(String(standardDiscountPercent));
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const dirty =
    capInput !== String(savedCap) ||
    discountInput !== String(savedDiscount) ||
    monthlyDiscountInput !== String(savedMonthlyDiscount) ||
    standardDiscountInput !== String(savedStandardDiscount);
  const remaining = Math.max(savedCap - created, 0);
  const pendingCreationCount = Math.max(reserved - created, 0);
  const isOpen = created < savedCap;

  async function handleSave() {
    const nextCap = Number(capInput);
    const nextDiscount = Number(discountInput);
    const nextMonthlyDiscount = Number(monthlyDiscountInput);
    const nextStandardDiscount = Number(standardDiscountInput);
    setPending(true);
    setFeedback(null);
    const result = await adminUpdateFoundingMemberProgramAction(
      nextCap,
      nextDiscount,
      nextMonthlyDiscount,
      nextStandardDiscount,
    );
    setPending(false);
    if ('error' in result) {
      setFeedback({ tone: 'error', text: result.error });
      return;
    }
    setSavedCap(result.cap);
    setSavedDiscount(result.discountPercent);
    setSavedMonthlyDiscount(result.monthlyDiscountPercent);
    setSavedStandardDiscount(result.standardDiscountPercent);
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
        payment, or {savedMonthlyDiscount}% off the first monthly payment.{' '}
        {isOpen
          ? `Once spots reach 0, new visitors are shown the waitlist instead, and every family tenant gets a standing ${savedStandardDiscount}% off (Single Story excluded) instead of the founding rate.`
          : `Spots are full -- every family tenant now gets a standing ${savedStandardDiscount}% off (Single Story excluded) unless they already claimed a spot or have a partner code.`}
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
          Annual %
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

        <label className="flex items-center gap-1.5 text-xs text-ink-600">
          Monthly %
          <input
            type="number"
            min={1}
            max={99}
            value={monthlyDiscountInput}
            disabled={pending}
            onChange={(event) => setMonthlyDiscountInput(event.target.value)}
            className="focus-ring w-16 rounded-lg border border-[rgb(var(--color-border))] bg-transparent px-2 py-1 text-xs text-ink-700"
          />
        </label>

        <label className="flex items-center gap-1.5 text-xs text-ink-600">
          Post-cap standard %
          <input
            type="number"
            min={0}
            max={99}
            value={standardDiscountInput}
            disabled={pending}
            onChange={(event) => setStandardDiscountInput(event.target.value)}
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
