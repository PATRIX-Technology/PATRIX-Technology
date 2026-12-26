'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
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
  isGoogleUser = false,
  locale,
}: {
  remaining: number;
  discountPercent: number;
  alreadyClaimed?: boolean;
  /** Google sign-in verifies the claim server-side with no WhatsApp number
   * needed (see claim_founding_member_spot, migration 0049) -- skip the
   * field entirely so claiming is a single click, not just an optional one. */
  isGoogleUser?: boolean;
  locale: string;
}) {
  const t = useTranslations('marketing.foundingMember');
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
        <p className="font-display text-lg text-ink-900">{t('claimedTitle')} 🎉</p>
        <p className="mt-2 text-sm text-ink-600">{t('claimedBody', { discountPercent })}</p>
        {/* This card only renders at all while the free story is still
            unused (see showFoundingMemberCard in dashboard/page.tsx), so
            reaching this branch always means "claimed, not yet created" --
            no extra prop needed to gate the button. Links to the children
            list rather than a specific child: it already has its own
            empty state ("add a child first") for a tenant with none yet,
            so this one link covers both cases. */}
        <Link href={`/${locale}/dashboard/children`} className="mt-4 inline-block">
          <Button size="lg">{t('claimedCta')}</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6">
      <p className="font-display text-lg text-ink-900">{t('claimTitle')}</p>
      <p className="mt-2 text-sm text-ink-600">
        {t('claimBody', { remaining, discountPercent, plural: remaining === 1 ? '' : 's' })}
      </p>
      {!isGoogleUser && (
        <>
          <p className="mt-2 text-xs text-ink-500">{t('claimVerifyHint')}</p>
          <div className="mt-4 max-w-xs">
            <TextField
              name="whatsapp"
              type="tel"
              label={t('claimWhatsappLabel')}
              value={whatsapp}
              onChange={(event) => setWhatsapp(event.target.value)}
              disabled={pending}
            />
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-coral-600">
          {error}
        </p>
      )}
      <div className="mt-4">
        <Button onClick={handleClaim} isLoading={pending} disabled={pending}>
          {t('claimSubmit')}
        </Button>
      </div>
    </div>
  );
}
