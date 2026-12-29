'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { submitPartnerApplicationAction } from '@/lib/actions/partner-apply';
import { TextField, Label } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/Card';

/**
 * Public self-registration form at /partner/apply. Grants nothing by
 * itself -- every submission is reviewed by the founder before any
 * account or referral code becomes active, per the Phase 2 instruction
 * "requiring owner approval before any partner account or referral code
 * becomes active". See submitPartnerApplicationAction / 0063_partner_portal.sql.
 *
 * Wio (UAE, multi-currency incl. USD, SWIFT) is the only payout method --
 * Wise/Payoneer were deliberately dropped (founder decision) rather than
 * left as unused options, so there's nothing to pick here.
 */
export function PartnerApplyForm() {
  const t = useTranslations('partner.apply');
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [desiredUsername, setDesiredUsername] = useState('');
  const [desiredReferralCode, setDesiredReferralCode] = useState('');
  const [pitch, setPitch] = useState('');
  const payoutMethod = 'wio_swift' as const;
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [beforeTerms, afterTerms] = t.raw('agreeToTerms').split('{terms}');

  async function handleSubmit() {
    setPending(true);
    setError(null);
    const result = await submitPartnerApplicationAction({
      email,
      fullName,
      desiredUsername,
      desiredReferralCode,
      pitch,
      payoutMethod,
      agreedToTerms,
    });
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
      <h1 className="font-display text-lg text-ink-900">{t('title')}</h1>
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
        <TextField
          name="desiredReferralCode"
          label={t('desiredReferralCode')}
          hint={t('desiredReferralCodeHint')}
          value={desiredReferralCode}
          onChange={(e) => setDesiredReferralCode(e.target.value)}
          disabled={pending}
        />
        <div className="flex flex-col gap-1.5">
          <Label>{t('payoutMethodLabel')}</Label>
          <p className="text-sm text-ink-700">{t('payoutMethodWio')}</p>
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

      <label className="mt-5 flex items-start gap-2 text-xs text-ink-600">
        <input
          type="checkbox"
          checked={agreedToTerms}
          onChange={(e) => setAgreedToTerms(e.target.checked)}
          disabled={pending}
          className="focus-ring mt-0.5 h-4 w-4 shrink-0 rounded border-[rgb(var(--color-border))]"
        />
        <span>
          {beforeTerms}
          <Link
            href={`/${locale}/partner/terms`}
            target="_blank"
            className="font-medium text-lagoon-600 underline"
          >
            {t('termsLink')}
          </Link>
          {afterTerms}
        </span>
      </label>

      {error && (
        <p role="alert" className="mt-3 text-sm text-coral-600">
          {error}
        </p>
      )}

      <div className="mt-5">
        <Button
          onClick={handleSubmit}
          isLoading={pending}
          disabled={pending || !email || !fullName || !desiredUsername || !agreedToTerms}
        >
          {t('submit')}
        </Button>
      </div>
    </Card>
  );
}
