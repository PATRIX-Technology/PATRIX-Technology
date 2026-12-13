'use client';

import { useState } from 'react';
import { claimFoundingMemberSpotAction } from '@/lib/actions/founding-member';
import { TextField } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

/**
 * Shown on a family tenant's dashboard home when the Founding Member
 * program is open and they haven't claimed yet. The actual eligibility
 * rules (family-only, one claim per tenant, cap, Google OAuth or
 * confirmed-email+WhatsApp verification) all live in
 * claim_founding_member_spot() (migration 0049) -- this just submits the
 * attempt and shows back whatever it says, success or not.
 */
export function FoundingMemberClaimCard({
  remaining,
  discountPercent,
  alreadyClaimed = false,
}: {
  remaining: number;
  discountPercent: number;
  alreadyClaimed?: boolean;
}) {
  const [whatsapp, setWhatsapp] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimed, setClaimed] = useState(alreadyClaimed);

  async function handleClaim() {
    setPending(true);
    setError(null);
    const result = await claimFoundingMemberSpotAction(whatsapp);
    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setClaimed(true);
  }

  if (claimed) {
    return (
      <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6">
        <p className="font-display text-lg text-ink-900">You&apos;re in as a Founding Member 🎉</p>
        <p className="mt-2 text-sm text-ink-600">
          1 free personalized story has been added to your account, and your {discountPercent}% annual discount will
          apply automatically at checkout.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6">
      <p className="font-display text-lg text-ink-900">Claim your Founding Member spot</p>
      <p className="mt-2 text-sm text-ink-600">
        Only {remaining} spot{remaining === 1 ? '' : 's'} left: 1 free personalized story with your child&apos;s photo,
        plus {discountPercent}% off your first annual subscription.
      </p>
      <p className="mt-2 text-xs text-ink-500">
        Signed in with Google? Just claim below. Otherwise, confirm your email and add a WhatsApp number so we can
        verify you.
      </p>
      <div className="mt-4 max-w-xs">
        <TextField
          name="whatsapp"
          type="tel"
          label="WhatsApp number (if not using Google sign-in)"
          value={whatsapp}
          onChange={(event) => setWhatsapp(event.target.value)}
          disabled={pending}
        />
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-coral-600">
          {error}
        </p>
      )}
      <div className="mt-4">
        <Button onClick={handleClaim} isLoading={pending} disabled={pending}>
          Claim my free story
        </Button>
      </div>
    </div>
  );
}
