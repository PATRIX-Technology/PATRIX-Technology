import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { loadSampleStoryManifest } from '@/lib/domain/sample-stories';
import { Card, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { StoryCarousel } from '@/components/marketing/StoryCarousel';
import { DemoRequestForm } from '@/components/marketing/DemoRequestForm';
import { BillingSection } from '@/components/dashboard/BillingSection';
import { FoundingMemberClaimCard } from '@/components/dashboard/FoundingMemberClaimCard';
import { getFoundingMemberStatusAction } from '@/lib/actions/founding-member';
import { flags } from '@/lib/flags';
import type { TenantType } from '@/types/database';

export default async function DashboardOverviewPage({ params }: { params: { locale: string } }) {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  const t = await getTranslations('dashboard.overview');
  if (!context) return null;

  const firstName = context.fullName.split(' ')[0];

  if (context.tenantType === 'family') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl text-ink-900">
          {t('welcome')}, {firstName}
        </h1>
        <Link href={`/${params.locale}/dashboard/children`}>
          <Button size="lg">{t('addChildCta')}</Button>
        </Link>
        <SamplesAndPlans tenantId={context.tenantId} audience="family" locale={params.locale} />
      </div>
    );
  }

  const [{ count: childrenCount }, { count: pendingApprovalCount }, { count: consentPendingCount }] =
    await Promise.all([
      supabase.from('children').select('id', { count: 'exact', head: true }).eq('tenant_id', context.tenantId),
      supabase
        .from('stories')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', context.tenantId)
        .eq('status', 'NEEDS_REVIEW'),
      supabase
        .from('children')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', context.tenantId)
        .eq('consent_status', 'pending'),
    ]);

  // Each tile links to where that count actually lives — the children
  // list (also where per-child consent status is shown) or the stories
  // list — so a tile is an entry point into the relevant work, not just
  // a number to look at.
  const stats = [
    { label: t('childrenCount'), value: childrenCount ?? 0, href: `/${params.locale}/dashboard/children` },
    { label: t('pendingApproval'), value: pendingApprovalCount ?? 0, href: `/${params.locale}/dashboard/stories` },
    { label: t('consentPending'), value: consentPendingCount ?? 0, href: `/${params.locale}/dashboard/children` },
  ];

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl text-ink-900">
        {t('welcome')}, {firstName}
      </h1>
      <Link href={`/${params.locale}/dashboard/children`}>
        <Button size="lg">{t('addChildCta')}</Button>
      </Link>
      <SamplesAndPlans tenantId={context.tenantId} audience="nursery" locale={params.locale} />
      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href} className="focus-ring block rounded-xl2">
            <Card className="cursor-pointer transition-colors hover:border-lagoon-700/50 hover:bg-ink-100">
              <CardTitle className="text-sm font-medium text-ink-500">{stat.label}</CardTitle>
              <p className="mt-2 font-display text-3xl text-ink-900">{stat.value}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * The sample stories + "choose a plan" block on the dashboard home tab,
 * shared by both tenant types. For a family account this is the whole
 * home tab (there is no free trial story any more — see
 * docs/DECISIONS.md "Removing the free trial story"), proving out the
 * product at zero marginal cost before asking for a subscription. For a
 * nursery it sits above that account's own operational stats, for the
 * same reason: pilot/trial nurseries see the product and its pricing
 * every time they land on their dashboard, not just once at signup.
 */
async function SamplesAndPlans({
  tenantId,
  audience,
  locale,
}: {
  tenantId: string;
  audience: TenantType;
  locale: string;
}) {
  const supabase = await createSupabaseServerClient();
  const t = await getTranslations('stories');
  const tDemo = await getTranslations('marketing.demoRequest');
  // Reuses the public landing page's own "Watch it in action" copy
  // (marketing.demoVideo) rather than adding a new message key — see the
  // portrait demo video block below.
  const tDemoVideo = await getTranslations('marketing.demoVideo');
  const manifest = loadSampleStoryManifest();

  const [{ data: plans }, { data: subscription }, { data: foundingMemberClaim }, { data: userData }] =
    await Promise.all([
      supabase.from('plans').select('*').eq('is_active', true).eq('audience', audience).order('price_monthly_cents'),
      supabase.from('subscriptions').select('*').eq('tenant_id', tenantId).maybeSingle(),
      audience === 'family'
        ? supabase.from('founding_member_claims').select('tenant_id').eq('tenant_id', tenantId).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.auth.getUser(),
    ]);
  const foundingMemberStatus = audience === 'family' ? await getFoundingMemberStatusAction() : null;
  const isGoogleUser = Boolean(userData.user?.identities?.some((identity) => identity.provider === 'google'));

  // Shows only the viewer's own current-locale story, not both side by
  // side — see docs/DECISIONS.md "Real sample stories generated for the
  // landing/home page carousel".
  const sampleLocale = locale === 'ar' ? ('ar' as const) : ('en' as const);
  const samplePages = manifest?.[sampleLocale];
  const demoPoster =
    sampleLocale === 'ar' ? '/images/marketing/demo-poster-ar.jpg' : '/images/marketing/demo-poster-en.jpg';

  const foundingMemberAlreadyClaimed = Boolean(foundingMemberClaim);
  const showFoundingMemberCard =
    audience === 'family' &&
    foundingMemberStatus &&
    !('error' in foundingMemberStatus) &&
    (foundingMemberAlreadyClaimed || foundingMemberStatus.isOpen);

  return (
    <>
      {showFoundingMemberCard && foundingMemberStatus && !('error' in foundingMemberStatus) && (
        <FoundingMemberClaimCard
          remaining={foundingMemberStatus.remaining}
          discountPercent={foundingMemberStatus.discountPercent}
          alreadyClaimed={foundingMemberAlreadyClaimed}
          isGoogleUser={isGoogleUser}
        />
      )}
      <Card>
        <CardTitle>{t('samplePreviewTitle')}</CardTitle>
        {samplePages && samplePages.length > 0 ? (
          <div className="mt-4 flex justify-center">
            <StoryCarousel
              dir={sampleLocale === 'ar' ? 'rtl' : 'ltr'}
              pages={samplePages.map((page) => ({
                pageNumber: page.pageNumber,
                imageSrc: page.publicPath,
                caption: page.text,
              }))}
            />
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-500">{t('samplePreviewComingSoon')}</p>
        )}

        {/* Same portrait phone-frame treatment as the public landing
            page's demo video section (src/app/[locale]/page.tsx) — kept
            locale-aware the same way the carousel above it is: one video
            for the viewer's own current locale, not both side by side. */}
        <div className="mt-8">
          <p className="text-center text-sm font-medium text-ink-600">{tDemoVideo('title')}</p>
          <div className="mx-auto mt-3 w-full max-w-[320px]">
            <div className="overflow-hidden rounded-[2.25rem] border-[6px] border-ink-50 bg-ink-50 shadow-card">
              <video
                className="aspect-[9/16] w-full rounded-[1.75rem] bg-[rgb(var(--color-bg))] object-cover"
                src={sampleLocale === 'ar' ? '/videos/demo-ar.mp4' : '/videos/demo-en.mp4'}
                poster={demoPoster}
                controls
                playsInline
                preload="metadata"
              />
            </div>
          </div>
        </div>
      </Card>
      <Card>
        <CardTitle>{tDemo('title')}</CardTitle>
        <p className="mt-1 text-sm text-ink-600">{tDemo('body')}</p>
        <div className="mt-4">
          <DemoRequestForm locale={locale} />
        </div>
      </Card>
      <Card>
        <CardTitle>Choose a plan</CardTitle>
        {flags.billing ? (
          <div className="mt-4">
            <BillingSection plans={plans ?? []} subscription={subscription ?? null} />
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-500">Subscriptions aren&apos;t available yet — check back soon.</p>
        )}
      </Card>
    </>
  );
}
