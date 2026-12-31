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
import { PartnerCodePrompt } from '@/components/dashboard/PartnerCodePrompt';
import { FoundingMemberClaimCard } from '@/components/dashboard/FoundingMemberClaimCard';
import { PlanClaimCard, type AlreadyClaimedPlan } from '@/components/dashboard/PlanClaimCard';
import { OfferCountdownBanner } from '@/components/dashboard/OfferCountdownBanner';
import { PricingUrgencyNotice } from '@/components/dashboard/PricingUrgencyNotice';
import { getFoundingMemberStatusAction } from '@/lib/actions/founding-member';
import { startOfferCountdownAction, type OfferType } from '@/lib/actions/offer-countdown';
import { sendWelcomeEmailIfDueAction } from '@/lib/actions/welcome-email';
import { PARTNER_CODE_DISCOUNT_PERCENT } from '@/lib/domain/partner-code';
import { resolveDiscountPercent, type FoundingProgramRates } from '@/lib/domain/billing';
import { flags } from '@/lib/flags';
import type { TenantType } from '@/types/database';

export default async function DashboardOverviewPage(props: {
  params: Promise<{ locale: string }>;
}) {
  const params = await props.params;
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  const t = await getTranslations('dashboard.overview');
  if (!context) return null;

  const firstName = context.fullName.split(' ')[0];

  if (context.tenantType === 'family') {
    await sendWelcomeEmailIfDueAction(params.locale);
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl text-ink-900">
          {t('welcome')}, {firstName}
        </h1>
        {!context.partnerCode && <PartnerCodePrompt locale={params.locale} />}
        <Link href={`/${params.locale}/dashboard/children`}>
          <Button size="lg">{t('addChildCta')}</Button>
        </Link>
        <SamplesAndPlans
          tenantId={context.tenantId}
          tenantName={context.tenantName}
          audience="family"
          locale={params.locale}
          partnerCode={context.partnerCode}
        />
      </div>
    );
  }

  const [
    { count: childrenCount },
    { count: pendingApprovalCount },
    { count: consentPendingCount },
  ] = await Promise.all([
    supabase
      .from('children')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', context.tenantId),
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
    {
      label: t('childrenCount'),
      value: childrenCount ?? 0,
      href: `/${params.locale}/dashboard/children`,
    },
    {
      label: t('pendingApproval'),
      value: pendingApprovalCount ?? 0,
      href: `/${params.locale}/dashboard/stories`,
    },
    {
      label: t('consentPending'),
      value: consentPendingCount ?? 0,
      href: `/${params.locale}/dashboard/children`,
    },
  ];

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl text-ink-900">
        {t('welcome')}, {firstName}
      </h1>
      <Link href={`/${params.locale}/dashboard/children`}>
        <Button size="lg">{t('addChildCta')}</Button>
      </Link>
      <SamplesAndPlans
        tenantId={context.tenantId}
        tenantName={context.tenantName}
        audience="nursery"
        locale={params.locale}
      />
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
 *
 * For a family tenant, pricing is deliberately gated: it only appears
 * once they've actually created their Founding Member free story (not
 * merely claimed the spot -- see migration 0058), or (once the 20-spot
 * cap of CREATED stories is full and they never claimed one) immediately,
 * since there's no free story left to offer them -- see PlanClaimCard's
 * own note. Nursery tenants are unaffected and keep their existing
 * unconditional "Choose a plan" card.
 */
async function SamplesAndPlans({
  tenantId,
  tenantName,
  audience,
  locale,
  partnerCode,
}: {
  tenantId: string;
  tenantName: string;
  audience: TenantType;
  locale: string;
  partnerCode?: string | null;
}) {
  const supabase = await createSupabaseServerClient();
  const t = await getTranslations('stories');
  const tDemo = await getTranslations('marketing.demoRequest');
  // Reuses the public landing page's own "Watch it in action" copy
  // (marketing.demoVideo) rather than adding a new message key — see the
  // portrait demo video block below.
  const tDemoVideo = await getTranslations('marketing.demoVideo');
  const manifest = loadSampleStoryManifest();

  const [
    { data: plans },
    { data: subscription },
    { data: foundingMemberClaim },
    { data: userData },
    { data: latestPlanClaim },
    { data: tenantRow },
  ] = await Promise.all([
    supabase
      .from('plans')
      .select('*')
      .eq('is_active', true)
      .eq('audience', audience)
      .order('price_monthly_cents'),
    supabase.from('subscriptions').select('*').eq('tenant_id', tenantId).maybeSingle(),
    audience === 'family'
      ? supabase
          .from('founding_member_claims')
          .select('tenant_id, story_created_at')
          .eq('tenant_id', tenantId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.auth.getUser(),
    audience === 'family'
      ? supabase
          .from('plan_claims')
          .select('plan_key, billing_interval, currency, discount_percent')
          .eq('tenant_id', tenantId)
          .order('claimed_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    audience === 'family'
      ? supabase
          .from('tenants')
          .select('special_discount_percent, founding_member_discount')
          .eq('id', tenantId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const foundingMemberStatus = audience === 'family' ? await getFoundingMemberStatusAction() : null;
  const isGoogleUser = Boolean(
    userData.user?.identities?.some((identity) => identity.provider === 'google'),
  );

  // Shows only the viewer's own current-locale story, not both side by
  // side — see docs/DECISIONS.md "Real sample stories generated for the
  // landing/home page carousel".
  const sampleLocale = locale === 'ar' ? ('ar' as const) : ('en' as const);
  const samplePages = manifest?.[sampleLocale];
  const demoPoster =
    sampleLocale === 'ar'
      ? '/images/marketing/demo-poster-ar.jpg'
      : '/images/marketing/demo-poster-en.jpg';

  const foundingMemberOk =
    audience === 'family' && foundingMemberStatus && !('error' in foundingMemberStatus)
      ? foundingMemberStatus
      : null;
  // Fails safe toward "the program has closed" rather than hiding
  // pricing entirely when the live spots-remaining RPC errors -- a
  // signed-in family tenant should always see SOME pricing path on their
  // dashboard home, never a blank section just because one status call
  // failed. The two lookups below this (the tenant's OWN claim row and
  // its OWN founding_member_discount flag) are plain table selects, not
  // this RPC, so they stay reliable even when the live counter isn't.
  const programIsOpen = Boolean(foundingMemberOk?.isOpen);
  const foundingMemberAlreadyClaimed = Boolean(foundingMemberClaim);
  // "Claimed" (reserved a spot) and "created" (actually used the free
  // story) are different things -- see migration 0058. The public 20-spot
  // cap tracks created stories, not claims, so a tenant who claimed but
  // hasn't created theirs yet still sees the Founding Member card (now in
  // its "already claimed" state, nudging them to add a child), never
  // pricing -- pricing is for once they've actually used their free story,
  // or never had one to claim in the first place.
  const foundingMemberStoryCreated = Boolean(foundingMemberClaim?.story_created_at);
  // Shown (in its claim-now or already-claimed state) as long as there's
  // still an unused free story in play for this tenant: either they
  // haven't claimed yet and spots are open, or they claimed and just
  // haven't created their story yet.
  const showFoundingMemberCard =
    foundingMemberOk !== null &&
    !foundingMemberStoryCreated &&
    (foundingMemberAlreadyClaimed || foundingMemberOk.isOpen);
  const hasPartnerCode = Boolean(partnerCode);
  // Pricing appears once their free story is actually used, or (if they
  // never claimed one at all) once the 20-spot cap is full -- a late
  // registrant with no free story ever available to them goes straight
  // to pricing instead of waiting on a card they can't use. A tenant with
  // a partner code also goes straight to pricing, even while Founding
  // Member spots are still open, so entering a code on sign-up or from
  // the dashboard prompt (PartnerCodePrompt) shows its discount right
  // away rather than waiting behind the Founding Member flow. No longer
  // gated on foundingMemberOk being non-null -- if the live status RPC
  // errors, programIsOpen already fails safe to false (see above), so a
  // family tenant still reaches pricing instead of seeing nothing.
  const showPlanClaimCard =
    audience === 'family' &&
    (foundingMemberStoryCreated || (!programIsOpen && !foundingMemberAlreadyClaimed) || hasPartnerCode);
  // Same resolver the real Stripe checkout route uses (resolveDiscountPercent,
  // in src/lib/domain/billing.ts), so this preview can never drift from
  // what checkout would actually charge: an ad hoc special_discount_percent
  // from /owner/subscriptions takes precedence over everything else; then
  // whichever of the partner-code rate, the claimed Founding Member rate
  // (tenants.founding_member_discount, same flag checkout reads -- not
  // gated on the free story actually being created, since checkout isn't
  // either), or the post-cap standing rate is highest for this tenant and
  // interval. The three never stack. A late registrant who falls into
  // showPlanClaimCard via the "cap is full, never claimed" branch gets the
  // standing rate only if they also have a partner code -- see
  // resolveDiscountPercent's own comment for why that's now required.
  const foundingProgramRates: FoundingProgramRates | null = foundingMemberOk
    ? {
        annualPercent: foundingMemberOk.discountPercent,
        monthlyPercent: foundingMemberOk.monthlyDiscountPercent,
        standardPercent: foundingMemberOk.standardDiscountPercent,
        isOpen: foundingMemberOk.isOpen,
      }
    : null;
  const isFoundingMemberTenant = Boolean(tenantRow?.founding_member_discount);

  // Which of the two real, DB-persisted offer countdowns (if any)
  // applies to this tenant right now -- see offer_countdowns (migration
  // 0115) and OfferCountdownBanner.tsx. A locked-in founding member
  // always sees their own founding_phase timer (their rate was earned
  // regardless of the live cap's current state); otherwise, once the
  // program has closed, a partner-referred tenant sees the
  // partner_post_founding timer; a non-partner tenant past the cap sees
  // no timer at all, just a static urgency notice.
  let offerType: OfferType | null = null;
  if (showPlanClaimCard) {
    if (isFoundingMemberTenant) offerType = 'founding_phase';
    else if (!programIsOpen && hasPartnerCode) offerType = 'partner_post_founding';
  }
  const offerCountdown = offerType ? await startOfferCountdownAction(offerType) : null;
  const foundingOfferExpired =
    offerType === 'founding_phase' &&
    offerCountdown !== null &&
    offerCountdown.claimedAt === null &&
    new Date(offerCountdown.expiresAt).getTime() <= Date.now();

  const resolverInput = {
    tenantType: audience,
    specialDiscountPercent: tenantRow?.special_discount_percent ?? null,
    hasPartnerCode,
    partnerCodeDiscountPercent: PARTNER_CODE_DISCOUNT_PERCENT,
    foundingMemberDiscount: isFoundingMemberTenant,
    foundingProgram: foundingProgramRates,
    foundingOfferExpired,
  };
  const billingAnnualDiscountPercent = resolveDiscountPercent({ ...resolverInput, billingInterval: 'annual' });
  const billingMonthlyDiscountPercent = resolveDiscountPercent({ ...resolverInput, billingInterval: 'monthly' });
  const showUrgencyNoticeOnly = showPlanClaimCard && offerType === null && !hasPartnerCode;

  let familyPlanRows: Array<{
    key: string;
    name: string;
    price_annual_cents_usd: number;
    price_monthly_cents_usd: number;
    price_annual_cents_aed: number;
    price_monthly_cents_aed: number;
    stories_per_month: number;
  }> = [];
  let singleStoryPriceAedCents = 0;
  if (showPlanClaimCard && !flags.billing) {
    // Fetch both currencies' rows at once and pair them by base key
    // (e.g. `family` <-> `family_aed`) rather than converting USD cents
    // into AED at display time -- the AED prices are their own real
    // `plans` rows (AED 40/80/480/960), not derived from a USD peg, so
    // PlanClaimCard must read each currency's own stored cents directly.
    // See docs/DECISIONS.md.
    const [{ data: allFamilyPlans }, { data: singleStoryPricing }] = await Promise.all([
      supabase
        .from('plans')
        .select('key, name, currency, price_annual_cents, price_monthly_cents, stories_per_month')
        .eq('audience', 'family')
        .eq('is_active', true),
      supabase.from('single_story_pricing').select('price_minor').eq('id', true).maybeSingle(),
    ]);
    const aedByBaseKey = new Map(
      (allFamilyPlans ?? [])
        .filter((p) => p.currency === 'AED')
        .map((p) => [p.key.replace(/_aed$/, ''), p]),
    );
    familyPlanRows = (allFamilyPlans ?? [])
      .filter((p) => p.currency === 'USD')
      .map((p) => {
        const aed = aedByBaseKey.get(p.key);
        return {
          key: p.key,
          name: p.name,
          stories_per_month: p.stories_per_month,
          price_annual_cents_usd: p.price_annual_cents,
          price_monthly_cents_usd: p.price_monthly_cents,
          price_annual_cents_aed: aed?.price_annual_cents ?? 0,
          price_monthly_cents_aed: aed?.price_monthly_cents ?? 0,
        };
      })
      .sort((a, b) => a.price_annual_cents_usd - b.price_annual_cents_usd);
    singleStoryPriceAedCents = singleStoryPricing?.price_minor ?? 0;
  }

  return (
    <>
      {showFoundingMemberCard && foundingMemberOk && (
        <FoundingMemberClaimCard
          remaining={foundingMemberOk.remaining}
          discountPercent={foundingMemberOk.discountPercent}
          alreadyClaimed={foundingMemberAlreadyClaimed}
          isGoogleUser={isGoogleUser}
          locale={locale}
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
      {audience === 'family' ? (
        flags.billing ? (
          <Card>
            <CardTitle>Choose a plan</CardTitle>
            <div className="mt-4">
              <BillingSection
                plans={plans ?? []}
                subscription={subscription ?? null}
                annualDiscountPercent={billingAnnualDiscountPercent}
                monthlyDiscountPercent={billingMonthlyDiscountPercent}
              />
            </div>
          </Card>
        ) : (
          showPlanClaimCard && (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Choose a plan</CardTitle>
                {offerCountdown && !foundingOfferExpired && !offerCountdown.claimedAt && (
                  <OfferCountdownBanner expiresAt={offerCountdown.expiresAt} />
                )}
                {showUrgencyNoticeOnly && <PricingUrgencyNotice />}
              </div>
              <div className="mt-4">
                <PlanClaimCard
                  plans={familyPlanRows}
                  annualDiscountPercent={billingAnnualDiscountPercent}
                  monthlyDiscountPercent={billingMonthlyDiscountPercent}
                  alreadyClaimed={latestPlanClaim as AlreadyClaimedPlan | null}
                  tenantName={tenantName}
                  offerType={offerType}
                  singleStoryPriceAedCents={singleStoryPriceAedCents}
                />
              </div>
            </Card>
          )
        )
      ) : (
        <Card>
          <CardTitle>Choose a plan</CardTitle>
          {flags.billing ? (
            <div className="mt-4">
              <BillingSection plans={plans ?? []} subscription={subscription ?? null} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink-500">
              Subscriptions aren&apos;t available yet — check back soon.
            </p>
          )}
        </Card>
      )}
    </>
  );
}
