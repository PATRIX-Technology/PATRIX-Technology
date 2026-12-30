'use client';

import { useEffect } from 'react';
import { useFormState } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { acceptPartnerInviteAction, type AcceptPartnerInviteResult } from '@/lib/actions/partner-invites-public';
import { useSafeFormReducer } from '@/lib/actions/use-safe-form-reducer';
import { PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '@/lib/domain/password';
import { SubmitButton } from '@/components/ui/SubmitButton';
import { TextField } from '@/components/ui/Input';

export function AcceptPartnerInviteForm({
  locale,
  token,
  email,
}: {
  locale: string;
  token: string;
  email: string;
}) {
  const t = useTranslations('partnerAccept');
  const tAuth = useTranslations('auth');
  const router = useRouter();
  const action = acceptPartnerInviteAction.bind(null, locale, token, email);
  const [state, formAction] = useFormState<AcceptPartnerInviteResult, FormData>(
    useSafeFormReducer(async (_prev, formData) => action(formData)),
    {},
  );

  useEffect(() => {
    if (state?.redirectTo) router.push(state.redirectTo);
  }, [state, router]);

  if (state?.emailConfirmationPending) {
    return <p className="text-sm text-ink-600">{t('emailConfirmationPending')}</p>;
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <TextField type="email" label={t('email')} value={email} disabled />
      <TextField name="fullName" label={t('fullName')} required />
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
      {state?.error && (
        <p role="alert" className="text-sm text-coral-600">
          {state.error}
        </p>
      )}
      <SubmitButton size="lg">{t('submit')}</SubmitButton>
    </form>
  );
}
