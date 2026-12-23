'use client';

import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useFormState } from 'react-dom';
import type { ActionResult } from '@/lib/actions/auth';
import { useSafeFormReducer } from '@/lib/actions/use-safe-form-reducer';
import { Button } from '@/components/ui/Button';
import { SubmitButton } from '@/components/ui/SubmitButton';
import { TextField } from '@/components/ui/Input';
import { AvatarPicker } from './AvatarPicker';
import { DEFAULT_AVATAR_CONFIG, type AvatarConfig } from '@/lib/domain/avatar';
import { NATIONALITY_OPTIONS } from '@/lib/domain/nationality';
import type { Pronoun, AppLocale, Nationality } from '@/types/database';

export interface ChildFormDefaults {
  firstName?: string;
  lastName?: string | null;
  arabicFirstName?: string | null;
  arabicLastName?: string | null;
  pronoun?: Pronoun;
  nationality?: Nationality;
  className?: string | null;
  preferredLanguage?: AppLocale;
  bilingualStories?: boolean;
  avatarConfig?: AvatarConfig;
}

/**
 * Shared name/pronoun/class/language/avatar fields for both adding and
 * editing a child — see AddChildDialog and EditChildDialog. Kept as one
 * component so the two forms can never quietly drift apart.
 */
export function ChildForm({
  action,
  defaultValues,
  submitLabel,
  onCancel,
  onSuccess,
}: {
  action: (formData: FormData) => Promise<ActionResult>;
  defaultValues?: ChildFormDefaults;
  submitLabel: string;
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const tForm = useTranslations('children.form');
  const locale = useLocale();
  const [avatar, setAvatar] = useState<AvatarConfig>(defaultValues?.avatarConfig ?? DEFAULT_AVATAR_CONFIG);
  const [preferredLanguage, setPreferredLanguage] = useState<AppLocale>(defaultValues?.preferredLanguage ?? 'en');
  const [bilingualStories, setBilingualStories] = useState(defaultValues?.bilingualStories ?? false);
  /** Arabic first name is mandatory whenever a story could be generated in
   * Arabic for this child — preferredLanguage "ar", or bilingualStories on
   * (which generates an Arabic side regardless of preferredLanguage). Kept
   * in sync with the same rule enforced server-side in
   * ChildFormSchema.superRefine (src/lib/domain/children.ts) — see
   * docs/DECISIONS.md "Arabic first name required when Arabic is in play". */
  const arabicNameRequired = preferredLanguage === 'ar' || bilingualStories;
  const [state, formAction] = useFormState<ActionResult, FormData>(
    useSafeFormReducer(async (_prev, formData) => {
      const result = await action(formData);
      if (!result.error) onSuccess();
      return result;
    }),
    {},
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <TextField
        name="firstName"
        label={tForm('firstName')}
        required
        maxLength={60}
        defaultValue={defaultValues?.firstName}
      />
      <TextField
        name="lastName"
        label={tForm('lastName')}
        maxLength={60}
        defaultValue={defaultValues?.lastName ?? ''}
      />
      <TextField
        name="arabicFirstName"
        label={arabicNameRequired ? tForm('arabicFirstNameRequired') : tForm('arabicFirstName')}
        hint={arabicNameRequired ? tForm('arabicFirstNameRequiredHint') : tForm('arabicFirstNameHint')}
        required={arabicNameRequired}
        dir="rtl"
        maxLength={60}
        defaultValue={defaultValues?.arabicFirstName ?? ''}
      />
      <TextField
        name="arabicLastName"
        label={tForm('arabicLastName')}
        dir="rtl"
        maxLength={60}
        defaultValue={defaultValues?.arabicLastName ?? ''}
      />
      <div>
        <label htmlFor="pronoun" className="mb-1.5 block text-sm font-medium text-ink-700">
          {tForm('pronoun')}
        </label>
        <select
          id="pronoun"
          name="pronoun"
          required
          defaultValue={defaultValues?.pronoun ?? ''}
          className="focus-ring w-full rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2"
        >
          {/* No pre-selected gender for a new child -- see docs/DECISIONS.md
              "Pronoun is binary only (no 'they')": there's no longer a
              neutral third option to default to, so this placeholder forces
              an explicit choice instead of silently picking one. */}
          <option value="" disabled>
            {tForm('pronounOptions.placeholder')}
          </option>
          <option value="she">{tForm('pronounOptions.she')}</option>
          <option value="he">{tForm('pronounOptions.he')}</option>
        </select>
      </div>
      <div>
        <label htmlFor="nationality" className="mb-1.5 block text-sm font-medium text-ink-700">
          {tForm('nationality')}
        </label>
        <select
          id="nationality"
          name="nationality"
          required
          defaultValue={defaultValues?.nationality ?? ''}
          className="focus-ring w-full rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2"
        >
          {/* No pre-selected nationality -- same reasoning as pronoun above:
              this drives which culturally-appropriate illustration the
              child gets (see src/lib/domain/nationality.ts), so it forces
              an explicit choice rather than silently defaulting to one. */}
          <option value="" disabled>
            {tForm('nationalityOptions.placeholder')}
          </option>
          {NATIONALITY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {locale === 'ar' ? option.labelAr : option.labelEn}
            </option>
          ))}
        </select>
      </div>
      <TextField name="className" label={tForm('class')} defaultValue={defaultValues?.className ?? ''} />
      <div>
        <label htmlFor="preferredLanguage" className="mb-1.5 block text-sm font-medium text-ink-700">
          {tForm('language')}
        </label>
        <select
          id="preferredLanguage"
          name="preferredLanguage"
          value={preferredLanguage}
          onChange={(e) => setPreferredLanguage(e.target.value as AppLocale)}
          className="focus-ring w-full rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2"
        >
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </select>
      </div>
      <label className="flex items-start gap-2 text-sm text-ink-700">
        <input
          type="checkbox"
          name="bilingualStories"
          checked={bilingualStories}
          onChange={(e) => setBilingualStories(e.target.checked)}
          className="focus-ring mt-0.5 h-4 w-4 rounded border-[rgb(var(--color-border))]"
        />
        <span>
          <span className="font-medium text-ink-800">{tForm('bilingualStories')}</span>
          <br />
          <span className="text-xs text-ink-500">{tForm('bilingualStoriesHint')}</span>
        </span>
      </label>
      <AvatarPicker value={avatar} onChange={setAvatar} />
      {state?.error && (
        <p role="alert" className="text-sm text-coral-600">
          {state.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {tForm('cancel')}
        </Button>
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
