'use client';

import { useState } from 'react';
import { submitPartnerApplicationAction } from '@/lib/actions/partner-apply';
import { TextField, Label } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/Card';

const PAYOUT_METHODS = [
  { value: 'wio_swift', label: 'Wio / SWIFT bank transfer' },
  { value: 'wise', label: 'Wise' },
  { value: 'payoneer', label: 'Payoneer' },
] as const;

/**
 * Public self-registration form at /partner/apply. Grants nothing by
 * itself -- every submission is reviewed by the founder before any
 * account or referral code becomes active, per the Phase 2 instruction
 * "requiring owner approval before any partner account or referral code
 * becomes active". See submitPartnerApplicationAction / 0063_partner_portal.sql.
 */
export function PartnerApplyForm() {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [desiredUsername, setDesiredUsername] = useState('');
  const [pitch, setPitch] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<(typeof PAYOUT_METHODS)[number]['value']>('wio_swift');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit() {
    setPending(true);
    setError(null);
    const result = await submitPartnerApplicationAction({ email, fullName, desiredUsername, pitch, payoutMethod });
    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <Card className="mx-auto max-w-lg text-center">
        <CardTitle>Application received</CardTitle>
        <p className="mt-2 text-sm text-ink-600">
          Thanks for applying to the Ownly Partner Program. We review every application by hand -- you&apos;ll
          hear back once it&apos;s reviewed. If you don&apos;t have an Ownly account yet with this email, create
          one now so your referral code can activate as soon as you&apos;re approved.
        </p>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-lg">
      <CardTitle>Apply to the Ownly Partner Program</CardTitle>
      <p className="mt-2 text-sm text-ink-600">
        Earn 12% commission on every new subscriber or Single Story purchase you refer, and 6% on every
        renewal -- paid monthly once your balance clears the minimum payout threshold.
      </p>

      <div className="mt-5 grid gap-4">
        <TextField
          name="fullName"
          label="Full name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          disabled={pending}
        />
        <TextField
          name="email"
          type="email"
          label="Email"
          hint="Use the same email you'll sign in to Ownly with -- that's how we link your approval to your account."
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={pending}
        />
        <TextField
          name="desiredUsername"
          label="Desired username"
          hint="3-32 characters: letters, numbers, - and _ only."
          required
          value={desiredUsername}
          onChange={(e) => setDesiredUsername(e.target.value)}
          disabled={pending}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="payoutMethod">Preferred payout method</Label>
          <select
            id="payoutMethod"
            className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-ink-900"
            value={payoutMethod}
            onChange={(e) => setPayoutMethod(e.target.value as (typeof PAYOUT_METHODS)[number]['value'])}
            disabled={pending}
          >
            {PAYOUT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pitch">Tell us about your audience (optional)</Label>
          <textarea
            id="pitch"
            rows={3}
            className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-ink-900"
            value={pitch}
            onChange={(e) => setPitch(e.target.value)}
            disabled={pending}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-coral-600">
          {error}
        </p>
      )}

      <div className="mt-5">
        <Button
          onClick={handleSubmit}
          isLoading={pending}
          disabled={pending || !email || !fullName || !desiredUsername}
        >
          Submit application
        </Button>
      </div>
    </Card>
  );
}
