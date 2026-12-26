'use client';

import { useFormState } from 'react-dom';
import { useTranslations } from 'next-intl';
import { submitContactMessageAction } from '@/lib/actions/contact';
import type { ActionResult } from '@/lib/actions/auth';
import { useSafeFormReducer } from '@/lib/actions/use-safe-form-reducer';
import { SubmitButton } from '@/components/ui/SubmitButton';
import { TextField } from '@/components/ui/Input';

export function ContactForm({ locale }: { locale: string }) {
  const t = useTranslations('contactPage');
  const action = submitContactMessageAction.bind(null, locale);
  const [state, formAction] = useFormState<ActionResult, FormData>(
    useSafeFormReducer(async (_prev, formData) => action(formData)),
    {},
  );

  if (state?.message) {
    return (
      <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-4 text-center">
        <p className="font-display text-ink-900">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3 text-start">
      {/* Honeypot -- visually hidden from real visitors, never shown as a labeled field. */}
      <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="contact-company">Company</label>
        <input id="contact-company" name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <TextField name="name" label={t('form.name')} required />
      <TextField name="email" type="email" label={t('form.email')} required />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-message" className="text-sm font-medium text-ink-700">
          {t('form.message')}
        </label>
        <textarea
          id="contact-message"
          name="message"
          rows={4}
          required
          className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-ink-900 placeholder:text-ink-400"
        />
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-coral-600">
          {state.error}
        </p>
      )}
      <SubmitButton size="lg">{t('form.submit')}</SubmitButton>
    </form>
  );
}
