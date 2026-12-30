import { use } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { NurseryDemoNotice } from '@/components/auth/NurseryDemoNotice';
import { AuthShell } from '@/components/auth/AuthShell';

export default function SignUpPage(props: { params: Promise<{ locale: string }> }) {
  const params = use(props.params);
  const t = useTranslations('auth.signUp');
  const marketing = useTranslations('marketing');
  const brand = useTranslations('brand');

  return (
    <AuthShell
      locale={params.locale}
      eyebrow={marketing('hero.eyebrow')}
      tagline={brand('tagline')}
    >
      <NurseryDemoNotice locale={params.locale} variant="card" />
      <p className="mt-6 text-center text-sm text-ink-500">
        {t('haveAccount')}{' '}
        <Link href={`/${params.locale}/sign-in`} className="font-medium text-lagoon-600">
          {t('signInInstead')}
        </Link>
      </p>
    </AuthShell>
  );
}
