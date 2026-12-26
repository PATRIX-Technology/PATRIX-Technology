'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { submitPartnerApplicationAction } from '@/lib/actions/partner-apply';
import { TextField, Label } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/Card';

const PAYOUT_METHODS = ['wio_swift', 'wise', 'payoneer'] as const;

/**
 * Public self-registration form at /partner/apply. Grants nothing by
 * itself -- every submission is reviewed by the founder before any
 * account or referral code becomes active, per the Phase 2 instruction
 * "requiring owner approval before any partner account or referral code
 * becomes active". See submitPartnerApplicationAction / 0063_partner_portal.sql.
 */
export function PartnerApplyForm() {
  const t = useTranslations('partner.apply');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [desiredUsername, setDesiredUsername] = useState('');
  const [pitch, setPitch] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<(typeof PAYOUT_METHODS)[number]>('wio_swift');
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
        <CardTitle>{t('submittedTitle')}</CardTitle>
        <p className="mt-2 text-sm text-ink-600">{t('submittedBody')}</p>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-lg">
      <CardTitle>{t('title')}</CardTitle>
      <p className="mt-2 text-sm text-ink-600">{t('body')}</p>

      <div className="mt-5 grid gap-4">
        <TextField
          name="fullName"
          label={t('fullName')}
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          disabled={pending}
        />
        <TextField
          name="email"
          type="email"
          label={t('email')}
          hint={t('emailHint')}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={pending}
        />
        <TextField
          name="desiredUsername"
          label={t('username')}
          hint={t('usernameHint')}
          required
          value={desiredUsername}
          onChange={(e) => setDesiredUsername(e.target.value)}
          disabled={pending}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="payoutMethod">{t('payoutMethodLabel')}</Label>
          <select
            id="payoutMethod"
            className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-ink-900"
            value={payoutMethod}
            onChange={(e) => setPayoutMethod(e.target.value as (typeof PAYOUT_METHODS)[number])}
            disabled={pending}
          >
            {PAYOUT_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(m === 'wio_swift' ? 'payoutMethodWio' : m === 'wise' ? 'payoutMethodWise' : 'payoutMethodPayoneer')}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pitch">{t('pitchLabel')}</Label>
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
          {t('submit')}
        </Button>
      </div>
    </Card>
  );
}
