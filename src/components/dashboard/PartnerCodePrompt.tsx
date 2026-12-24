'use client';

import { useEffect, useState } from 'react';
import { useFormState } from 'react-dom';
import { useTranslations } from 'next-intl';
import { submitPartnerCodeAction } from '@/lib/actions/partner-code';
import { useSafeFormReducer } from '@/lib/actions/use-safe-form-reducer';
import { TextField } from '@/components/ui/Input';
import { SubmitButton } from '@/components/ui/SubmitButton';
import type { ActionResult } from '@/lib/actions/auth';

/**
 * Subtle, dismissible nudge for the partner/influencer code the signup
 * form never collected -- Google sign-in, phone signup, or anyone who
 * just left it blank. Only rendered by the caller when the viewer's
 * own profile has no partner_code yet (see supabase/migrations/0060),
 * so a code already on file never shows this again. Dismissing just
 * hides it for this page view -- it isn't persisted, so it can
 * reappear on a later visit if they still haven't entered one; that's
 * an acceptable trade for not needing a second column just to track a
 * "don't ask again" flag on a one-time optional nudge.
 */
export function PartnerCodePrompt({ locale }: { locale: string }) {
  const t = useTranslations('dashboard.partnerCodePrompt');
  const [dismissed, setDismissed] = useState(false);
  const action = submitPartnerCodeAction.bind(null, locale);
  const [state, formAction] = useFormState<ActionResult, FormData>(
    useSafeFormReducer(async (_prev, formData) => action(formData)),
    {},
  );

  useEffect(() => {
    if (state?.message === 'saved') setDismissed(true);
  }, [state]);

  if (dismissed) return null;

  return (
    <div className="flex flex-col gap-3 rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink-800">{t('title')}</p>
        <p className="mt-0.5 text-sm text-ink-500">{t('body')}</p>
      </div>
      <form action={formAction} className="flex items-end gap-2">
        <TextField name="partnerCode" label="" aria-label={t('placeholder')} placeholder={t('placeholder')} />
        <SubmitButton size="sm" variant="secondary">
          {t('submit')}
        </SubmitButton>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t('dismiss')}
          className="focus-ring shrink-0 rounded-full p-1.5 text-ink-500 hover:bg-ink-100"
        >
          ✕
        </button>
      </form>
      {state?.error && (
        <p role="alert" className="text-xs text-coral-600">
          {state.error}
        </p>
      )}
    </div>
  );
}
