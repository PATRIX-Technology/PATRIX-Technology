'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { joinFoundingMemberWaitlistAction } from '@/lib/actions/founding-member';
import { TextField } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

/**
 * Zero-AI-cost fallback shown once the Founding Member cap is reached --
 * still locks in the 40% annual launch discount, just without the free
 * trial story. Collects name + email + an optional WhatsApp number, no
 * story generation or Gemini spend involved either way.
 */
export function FoundingMemberWaitlistForm() {
  const t = useTranslations('marketing.foundingMember');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  async function handleSubmit() {
    setPending(true);
    setError(null);
    const result = await joinFoundingMemberWaitlistAction(name, email, whatsapp);
    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setJoined(true);
  }

  if (joined) {
    return (
      <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6 text-center">
        <p className="font-display text-lg text-ink-900">{t('waitlistSuccessTitle')}</p>
        <p className="mt-2 text-sm text-ink-600">{t('waitlistSuccessBody')}</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6">
      <p className="font-display text-lg text-ink-900">{t('waitlistFormTitle')}</p>
      <p className="mt-2 text-sm text-ink-600">{t('waitlistFormBody')}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <TextField
          name="name"
          label={t('waitlistName')}
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={pending}
        />
        <TextField
          name="email"
          type="email"
          label={t('waitlistEmail')}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={pending}
        />
        <div className="sm:col-span-2">
          <TextField
            name="whatsapp"
            type="tel"
            label={t('waitlistWhatsapp')}
            value={whatsapp}
            onChange={(event) => setWhatsapp(event.target.value)}
            disabled={pending}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-coral-600">
          {error}
        </p>
      )}
      <div className="mt-4">
        <Button onClick={handleSubmit} isLoading={pending} disabled={pending || !name || !email}>
          {t('waitlistSubmit')}
        </Button>
      </div>
    </div>
  );
}
