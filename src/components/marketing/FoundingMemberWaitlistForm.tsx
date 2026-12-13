'use client';

import { useState } from 'react';
import { joinFoundingMemberWaitlistAction } from '@/lib/actions/founding-member';
import { TextField } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

/**
 * Zero-AI-cost fallback shown once the Founding Member cap is reached --
 * just collects an email (+ optional WhatsApp number), no story
 * generation or Gemini spend involved either way.
 */
export function FoundingMemberWaitlistForm() {
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  async function handleSubmit() {
    setPending(true);
    setError(null);
    const result = await joinFoundingMemberWaitlistAction(email, whatsapp);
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
        <p className="font-display text-lg text-ink-900">You&apos;re on the waitlist</p>
        <p className="mt-2 text-sm text-ink-600">We&apos;ll let you know if a Founding Member spot opens up.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6">
      <p className="font-display text-lg text-ink-900">All Founding Member spots are claimed</p>
      <p className="mt-2 text-sm text-ink-600">Join the waitlist and we&apos;ll reach out if a spot opens up.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <TextField
          name="email"
          type="email"
          label="Email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={pending}
        />
        <TextField
          name="whatsapp"
          type="tel"
          label="WhatsApp number (optional)"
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
        <Button onClick={handleSubmit} isLoading={pending} disabled={pending || !email}>
          Join waitlist
        </Button>
      </div>
    </div>
  );
}
