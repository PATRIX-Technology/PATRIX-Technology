'use client';

import { useEffect } from 'react';
import { useFormState } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { familySignUpAction } from '@/lib/actions/family';
import type { ActionResult } from '@/lib/actions/auth';
import { useSafeFormReducer } from '@/lib/actions/use-safe-form-reducer';
import { PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '@/lib/domain/password';
import { SubmitButton } from '@/components/ui/SubmitButton';
import { TextField } from '@/components/ui/Input';
import { LegalAgreementCheckbox } from '@/components/auth/LegalAgreementCheckbox';

export function FamilySignUpForm({
  locale,
  referralCode,
  partnerCode,
}: {
  locale: string;
  referralCode?: string;
  partnerCode?: string;
}) {
  const t = useTranslations('auth.familySignUp');
  const tAuth = useTranslations('auth');
  const router = useRouter();
  const action = familySignUpAction.bind(null, locale);
  const [state, formAction] = useFormState<ActionResult, FormData>(
    useSafeFormReducer(async (_prev, formData) => action(formData)),
    {},
  );

  useEffect(() => {
    if (state?.redirectTo) router.push(state.redirectTo);
  }, [state, router]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="referralCode" value={referralCode ?? ''} />
      <TextField name="fullName" label={t('fullName')} required />
      <TextField name="email" type="email" label={t('email')} required />
      <TextField
        name="password"
        type="password"
        label={t('password')}
        hint={tAuth('passwordHint', { min: PASSWORD_MIN_LENGTH })}
        required
        minLength={PASSWORD_MIN_LENGTH}
        pattern={PASSWORD_PATTERN}
        title={tAuth('passwordHint', { min: PASSWORD_MIN_LENGTH })}
      />
      <TextField name="partnerCode" label={t('partnerCode')} defaultValue={partnerCode ?? ''} />
      <LegalAgreementCheckbox locale={locale} />
      {state?.error && (
        <p role="alert" className="text-sm text-coral-600">
          {state.error}
        </p>
      )}
      <SubmitButton size="lg">{t('submit')}</SubmitButton>
    </form>
  );
}
