import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import {
  getCurrentPartnerContext,
  getMyPartnerApplicationStatus,
} from '@/lib/domain/partner-session';
import {
  getMyPartnerOrdersAction,
  getMyPartnerPayoutBatchesAction,
  getMyPartnerCustomersAction,
  getPartnerPayoutThresholdAction,
} from '@/lib/actions/partner-dashboard';
import { Card, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SignInForm } from '@/components/auth/SignInForm';
import { AuthDivider } from '@/components/auth/AuthDivider';
import { Logo } from '@/components/brand/Logo';
import { PartnerDashboard } from '@/components/partner/PartnerDashboard';
import { isLocale, type Locale } from '@/i18n/config';
import { buildPageMetadata } from '@/lib/seo/metadata';

const TITLE: Record<Locale, string> = {
  en: 'Partner Portal | Ownly',
  ar: 'بوابة الشركاء | أونلي',
};

const DESCRIPTION: Record<Locale, string> = {
  en: 'Sign in to track your Ownly referrals, commissions, and payouts — or apply to become an Ownly Partner and earn 12% commission on every subscription you refer.',
  ar: 'سجّل الدخول لمتابعة إحالاتك وعمولاتك ودفعاتك في أونلي — أو قدّم طلبًا لتصبح شريكًا واكسب عمولة 12% على كل اشتراك تحيله.',
};

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return buildPageMetadata({ locale, path: '/partner', title: TITLE, description: DESCRIPTION });
}

export default async function PartnerPortalPage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const t = await getTranslations('partner.portal');
  const supabase = await createSupabaseServerClient();
  const { data: userData } = await supabase.auth.getUser();

  if (!userData.user) {
    return (
      <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
        <Link href={`/${params.locale}`} className="focus-ring inline-flex items-center justify-center rounded-xl2">
          <Logo size={56} />
        </Link>
        <Card>
          <CardTitle>{t('title')}</CardTitle>
          <p className="mt-2 text-sm text-ink-600">{t('signedOutBody')}</p>
          <div className="mt-4 text-start">
            <SignInForm locale={params.locale} redirectTo={`/${params.locale}/partner`} />
          </div>
          <AuthDivider label={t('newPartnerDivider')} />
          <Link href={`/${params.locale}/partner/apply`}>
            <Button variant="secondary" size="lg" className="w-full">
              {t('applyCta')}
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  // MFA is optional (recommended) here, same as the regular tenant
  // dashboard -- per founder decision, reversing the earlier mandatory
  // gate. See docs/DECISIONS.md "MFA made optional for the Partner
  // Portal" and, for the original reasoning this reverses, "MFA is
  // mandatory for the Partner Portal". A partner who already enrolled
  // voluntarily still has to complete the step-up challenge every
  // session, same as the dashboard layout -- enrolling isn't decorative
  // once chosen.
  const mfaGate = await getMfaStatus(supabase);
  if (mfaGate.status === 'needs_challenge') {
    redirect(`/${params.locale}/partner/mfa-challenge`);
  }
  const mfaEnabled = mfaGate.status === 'ok';

  const partner = await getCurrentPartnerContext(supabase);
  if (!partner) {
    const application = await getMyPartnerApplicationStatus(supabase);

    if (application?.status === 'pending') {
      return (
        <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
          <Card>
            <CardTitle>{t('pendingTitle')}</CardTitle>
            <p className="mt-2 text-sm text-ink-600">
              {t('pendingBody', {
                date: new Date(application.createdAt).toLocaleDateString(params.locale),
              })}
            </p>
          </Card>
        </div>
      );
    }

    if (application?.status === 'rejected') {
      return (
        <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
          <Card>
            <CardTitle>{t('rejectedTitle')}</CardTitle>
            <p className="mt-2 text-sm text-ink-600">
              {application.rejectionReason ?? t('rejectedFallback')}
            </p>
            <div className="mt-4">
              <Link href={`/${params.locale}/partner/apply`}>
                <Button variant="secondary">{t('applyAgain')}</Button>
              </Link>
            </div>
          </Card>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
        <Card>
          <CardTitle>{t('noApplicationTitle')}</CardTitle>
          <p className="mt-2 text-sm text-ink-600">{t('noApplicationBody')}</p>
          <div className="mt-4">
            <Link href={`/${params.locale}/partner/apply`}>
              <Button>{t('applyNow')}</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (partner.status === 'paused') {
    return (
      <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
        <Card>
          <CardTitle>{t('pausedTitle')}</CardTitle>
          <p className="mt-2 text-sm text-ink-600">{t('pausedBody')}</p>
        </Card>
      </div>
    );
  }

  const [ordersResult, batchesResult, customersResult, thresholdResult] = await Promise.all([
    getMyPartnerOrdersAction(),
    getMyPartnerPayoutBatchesAction(),
    getMyPartnerCustomersAction(),
    getPartnerPayoutThresholdAction(),
  ]);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <h1 className="font-display text-2xl text-ink-900">{t('dashboardTitle')}</h1>
      <PartnerDashboard
        partner={partner}
        appUrl={appUrl}
        mfaEnabled={mfaEnabled}
        orders={'orders' in ordersResult ? ordersResult.orders : []}
        batches={'batches' in batchesResult ? batchesResult.batches : []}
        customers={'customers' in customersResult ? customersResult.customers : []}
        threshold={
          'threshold' in thresholdResult
            ? thresholdResult.threshold
            : { minPayoutUsdCents: 5000, minPayoutAedMinor: 18400 }
        }
      />
    </div>
  );
}
