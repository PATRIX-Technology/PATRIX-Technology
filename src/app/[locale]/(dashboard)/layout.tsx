import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { getMfaStatus } from '@/lib/domain/mfa';
import { DashboardNav } from '@/components/dashboard/DashboardNav';
import { PendingApprovalScreen } from '@/components/dashboard/PendingApprovalScreen';
import { GenerationProgressBanner } from '@/components/stories/GenerationProgressBanner';
import { TopContactBar } from '@/components/marketing/TopContactBar';
import { whatsappLink } from '@/lib/config/contact';

export default async function DashboardLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const params = await props.params;

  const { children } = props;

  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);

  if (!context) {
    redirect(`/${params.locale}/sign-in`);
  }

  // MFA is optional for regular tenant users, unlike the mandatory owner
  // gate — see docs/DECISIONS.md "Optional-but-recommended MFA for
  // regular users". Someone who never enrolled isn't forced to; someone
  // who DID enroll a TOTP factor always has to complete the step-up
  // before reaching any dashboard page, or a voluntarily-added second
  // factor would just be decorative.
  const mfaStatus = await getMfaStatus(supabase);
  if (mfaStatus.status === 'needs_challenge') {
    redirect(`/${params.locale}/mfa/challenge`);
  }

  const t = await getTranslations('dashboard.nav');
  const topBar = await getTranslations('marketing');
  const whatsappHref = whatsappLink(topBar('topBar.whatsappMessage'));
  const contactHref = `/${params.locale}/contact`;

  // Nursery sign-up requires manual approval before any access -- see
  // docs/DECISIONS.md "Nursery sign-up requires manual approval before any
  // access". The entire dashboard is replaced by this screen until the
  // founder activates the tenant from /owner/subscriptions/nursery; this
  // is a convenience for a real user, not the security boundary (that's
  // the pending_approval check inside create_story() and the
  // print_orders RLS policy).
  if (context.subscriptionStatus === 'pending_approval') {
    const pendingT = await getTranslations('dashboard.pendingApprovalScreen');
    return (
      <PendingApprovalScreen
        locale={params.locale}
        whatsappHref={whatsappHref}
        labels={{
          title: pendingT('title'),
          body: pendingT('body'),
          contactCta: pendingT('contactCta'),
          signOut: pendingT('signOut'),
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <TopContactBar
        text={topBar('topBar.text')}
        cta={topBar('topBar.cta')}
        href={contactHref}
      />
      <div className="flex flex-1 flex-col md:flex-row">
        <DashboardNav
          locale={params.locale}
          tenantName={context.tenantName}
          tenantType={context.tenantType}
          fullName={context.fullName}
          role={context.role}
          labels={{
            overview: t('overview'),
            children: t('children'),
            stories: t('stories'),
            templates: t('templates'),
            orders: t('orders'),
            staff: t('staff'),
            settings: t('settings'),
            usage: t('usage'),
            support: t('support'),
            invite: t('invite'),
            legal: t('legal'),
          }}
        />
        <main className="flex-1 bg-[rgb(var(--color-surface))] p-6 md:p-10">{children}</main>
        <GenerationProgressBanner locale={params.locale} />
      </div>
    </div>
  );
}
