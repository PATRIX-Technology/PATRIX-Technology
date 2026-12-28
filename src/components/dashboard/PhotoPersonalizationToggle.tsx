'use client';

import { useFormState } from 'react-dom';
import { useTranslations } from 'next-intl';
import { setPhotoPersonalizationOptInAction } from '@/lib/actions/tenant';
import { useSafeFormReducer } from '@/lib/actions/use-safe-form-reducer';
import { SubmitButton } from '@/components/ui/SubmitButton';
import type { ActionResult } from '@/lib/actions/auth';

/**
 * Nursery-owner-only opt-in checkbox for photo-based story
 * personalisation (see docs/DECISIONS.md "Clean reference-photo
 * unavailable states, not a silently missing card") -- the column this
 * saves existed since migration 0010 but had no UI anywhere to set it
 * until now.
 */
export function PhotoPersonalizationToggle({ locale, optedIn }: { locale: string; optedIn: boolean }) {
  const t = useTranslations('dashboard.settings');
  const [state, formAction] = useFormState<ActionResult, FormData>(
    useSafeFormReducer(async (_prev, formData) =>
      setPhotoPersonalizationOptInAction(locale, formData.get('optedIn') === 'on'),
    ),
    {},
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex items-start gap-2 text-sm text-ink-700">
        <input
          type="checkbox"
          name="optedIn"
          defaultChecked={optedIn}
          className="focus-ring mt-0.5 h-4 w-4 rounded border-[rgb(var(--color-border))]"
        />
        <span>{t('photoPersonalizationCheckboxLabel')}</span>
      </label>
      {state?.error && <p className="text-sm text-coral-600">{state.error}</p>}
      <SubmitButton size="sm" className="self-start">
        {t('photoPersonalizationSave')}
      </SubmitButton>
    </form>
  );
}
