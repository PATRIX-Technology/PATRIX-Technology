import { use } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { FamilySignUpForm } from '@/components/auth/FamilySignUpForm';
import { PhoneFamilySignUpForm } from '@/components/auth/PhoneFamilySignUpForm';
import { AuthMethodTabs } from '@/components/auth/AuthMethodTabs';
import { NurseryDemoNotice } from '@/components/auth/NurseryDemoNotice';
import { GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { AuthDivider } from '@/components/auth/AuthDivider';
import { Card } from '@/components/ui/Card';
import { flags } from '@/lib/flags';
import { isLocale, type Locale } from '@/i18n/config';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbJsonLd, JsonLdScript } from '@/lib/seo/json-ld';

const TITLE: Record<Locale, string> = {
  en: 'Create Your Family Account | Ownly',
  ar: 'أنشئ حساب عائلتك | أونلي',
};

const BREADCRUMB_NAMES: Record<Locale, { home: string; page: string }> = {
  en: { home: 'Ownly', page: 'Create Your Family Account' },
  ar: { home: 'أونلي', page: 'أنشئ حساب عائلتك' },
};

const DESCRIPTION: Record<Locale, string> = {
  en: 'Sign up as a parent or guardian to start creating personalized, bilingual storybooks starring your own child.',
  ar: 'سجّل كأحد الوالدين أو ولي الأمر لتبدأ في إنشاء قصص مصورة مخصصة ثنائية اللغة تجعل طفلك بطل قصته.',
};

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return buildPageMetadata({
    locale,
    path: '/family/sign-up',
    title: TITLE,
    description: DESCRIPTION,
  });
}

export default function FamilySignUpPage(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ ref?: string; partner?: string; authError?: string; googleNoAccount?: string }>;
}) {
  const searchParams = use(props.searchParams);
  const params = use(props.params);
  const t = useTranslations('auth.familySignUp');
  const tSignUp = useTranslations('auth.signUp');
  const tPhone = useTranslations('auth.phone');
  const tGoogle = useTranslations('auth.google');
  const referralCode = typeof searchParams.ref === 'string' ? searchParams.ref : undefined;
  // Deliberately a different param from `ref` above -- `ref` resolves
  // against tenants.referral_code (family-refers-family, InviteLinkBox),
  // `partner` against partners.referral_code via set_partner_code(). Two
  // separate code spaces; see docs/DECISIONS.md "Partner referral links
  // actually prefill the partner code field".
  const partnerCode = typeof searchParams.partner === 'string' ? searchParams.partner : undefined;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  const names = BREADCRUMB_NAMES[locale];

  return (
    <main className="flex min-h-screen items-center justify-center bg-[rgb(var(--color-surface))] px-4 py-12">
      <JsonLdScript
        data={buildBreadcrumbJsonLd(locale, [
          { name: names.home, path: '' },
          { name: names.page, path: '/family/sign-up' },
        ])}
      />
      <Card className="w-full max-w-md">
        <h1 className="mb-2 font-display text-2xl text-ink-900">{t('title')}</h1>
        <p className="mb-6 text-sm text-ink-600">{t('body')}</p>
        {(searchParams.authError || searchParams.googleNoAccount) && (
          <p role="alert" className="mb-4 text-sm text-coral-600">
            {searchParams.googleNoAccount ? tGoogle('noAccount') : tGoogle('error')}
          </p>
        )}
        <GoogleAuthButton
          flow="family"
          locale={params.locale}
          label={tGoogle('continueWith')}
          referralCode={referralCode}
          partnerCode={partnerCode}
        />
        <AuthDivider label={tGoogle('orDivider')} />
        {flags.phoneAuth ? (
          <AuthMethodTabs
            emailLabel={tPhone('emailTab')}
            phoneLabel={tPhone('phoneTab')}
            emailContent={
              <FamilySignUpForm locale={params.locale} referralCode={referralCode} partnerCode={partnerCode} />
            }
            phoneContent={
              <PhoneFamilySignUpForm locale={params.locale} referralCode={referralCode} partnerCode={partnerCode} />
            }
          />
        ) : (
          <FamilySignUpForm locale={params.locale} referralCode={referralCode} partnerCode={partnerCode} />
        )}
        <p className="mt-6 text-center text-sm text-ink-500">
          {tSignUp('haveAccount')}{' '}
          <Link href={`/${params.locale}/sign-in`} className="font-medium text-lagoon-600">
            {tSignUp('signInInstead')}
          </Link>
        </p>
        <NurseryDemoNotice locale={params.locale} variant="inline" className="mt-2 text-center" />
      </Card>
    </main>
  );
}
