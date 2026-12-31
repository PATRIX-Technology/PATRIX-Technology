'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { claimPlanAction } from '@/lib/actions/plan-claim';
import type { OfferType } from '@/lib/actions/offer-countdown';
import { activeDiscountPercentForInterval, discountedCents, formatPriceAmount } from '@/lib/domain/billing';
import { whatsappLink } from '@/lib/config/contact';
import { CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

type Currency = 'USD' | 'AED';
type BillingInterval = 'annual' | 'monthly';

type PlanRow = {
  key: string;
  name: string;
  // Each plan tier is backed by two real `plans` rows (e.g. `family` in
  // USD, `family_aed` in AED) -- these are that row's own stored cents
  // for each currency, never a converted value. There is no fixed
  // USD<->AED peg in this app's pricing anymore: the AED prices were
  // chosen as round UAE numbers (AED 40/80/480/960), not derived from
  // the USD ones, so converting one into the other at display time
  // would show a number that doesn't match what either currency's own
  // Stripe price actually charges. See docs/DECISIONS.md.
  price_annual_cents_usd: number;
  price_monthly_cents_usd: number;
  price_annual_cents_aed: number;
  price_monthly_cents_aed: number;
  stories_per_month: number;
};

export interface AlreadyClaimedPlan {
  plan_key: string;
  billing_interval: BillingInterval;
  currency: Currency;
  discount_percent: number | null;
}

function formatCurrency(cents: number, currency: Currency): string {
  const amount = formatPriceAmount(cents);
  return currency === 'AED' ? `AED ${amount}` : `$${amount}`;
}

/**
 * Shown on a family tenant's dashboard home ONLY once pricing should
 * actually be visible to them -- after they've actually created their
 * Founding Member free story (not merely claimed the spot), or (once the
 * 20-spot cap of created stories is full and they never claimed one)
 * immediately, since there's no free story left to offer them. See the
 * gating logic in src/app/[locale]/(dashboard)/dashboard/page.tsx.
 *
 * "One tap" claim: no name/email form like the old public PlanPicker had
 * -- tenant_id comes from the signed-in session, so picking a plan and
 * tapping the claim button is the whole flow. The claim is saved to
 * plan_claims (visible to the founder in the Owner Portal "Plan Claims"
 * tab) and the tenant is also offered a WhatsApp fast-path to message
 * the founder directly for onboarding help.
 */
export function PlanClaimCard({
  plans,
  annualDiscountPercent,
  monthlyDiscountPercent,
  alreadyClaimed,
  tenantName,
  offerType,
  singleStoryPriceAedCents,
}: {
  plans: PlanRow[];
  /** First-payment discount percent for annual billing, if any applies
   * to this tenant right now -- never stacked, whichever is highest; see
   * resolveDiscountPercent in src/lib/domain/billing.ts, computed
   * server-side by this component's caller. 0 shows no discount. */
  annualDiscountPercent: number;
  /** Same, for monthly billing -- often a different rate than annual
   * (e.g. a founding member's monthly rate is partner-referred only). */
  monthlyDiscountPercent: number;
  alreadyClaimed: AlreadyClaimedPlan | null;
  tenantName?: string;
  /** Which real, DB-persisted offer countdown (if any) is currently
   * active for this tenant -- see offer_countdowns (migration 0115).
   * Passed straight through to claimPlanAction so a claim inside the
   * window locks that offer's discount in permanently. */
  offerType?: OfferType | null;
  /** single_story_pricing's own stored AED price_minor (see
   * src/app/api/billing/checkout/single-story/route.ts, which reads the
   * same row) -- Single Story has no USD row in that table at all, so
   * the USD figure below stays the one fixed, never-discounted display
   * value ($15.00) rather than a converted one. */
  singleStoryPriceAedCents: number;
}) {
  const t = useTranslations('dashboard.planClaim');
  const shared = useTranslations('marketing.foundingMember');
  const [currency, setCurrency] = useState<Currency>(alreadyClaimed?.currency ?? 'USD');
  const [billingInterval, setBillingInterval] = useState<BillingInterval>(
    alreadyClaimed?.billing_interval ?? 'annual',
  );
  const [selectedPlanKey, setSelectedPlanKey] = useState<string | undefined>(
    alreadyClaimed?.plan_key ?? plans[0]?.key,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimed, setClaimed] = useState(Boolean(alreadyClaimed));

  if (!plans || plans.length === 0) return null;
  // plans.length > 0 is already guaranteed above; noUncheckedIndexedAccess
  // still types plans[0] as possibly undefined, so assert it here.
  const selectedPlan = plans.find((plan) => plan.key === selectedPlanKey) ?? plans[0]!;
  const discountPercent = activeDiscountPercentForInterval(
    billingInterval,
    annualDiscountPercent,
    monthlyDiscountPercent,
  );
  const hasDiscount = discountPercent > 0;

  function priceFor(plan: PlanRow): { display: string; perYearOrMonth: string } {
    const baseCents =
      currency === 'USD'
        ? billingInterval === 'monthly'
          ? plan.price_monthly_cents_usd
          : plan.price_annual_cents_usd
        : billingInterval === 'monthly'
          ? plan.price_monthly_cents_aed
          : plan.price_annual_cents_aed;
    const finalCents = hasDiscount ? discountedCents(baseCents, discountPercent) : baseCents;
    return {
      display: formatCurrency(finalCents, currency),
      perYearOrMonth: billingInterval === 'monthly' ? shared('priceSuffixMonthly') : shared('priceSuffix'),
    };
  }

  const selectedPrice = priceFor(selectedPlan);
  const intervalLabel =
    billingInterval === 'annual' ? shared('billingAnnual') : shared('billingMonthly');

  async function handleClaim() {
    setPending(true);
    setError(null);
    const result = await claimPlanAction({
      planKey: selectedPlan.key,
      billingInterval,
      currency,
      discountPercent: hasDiscount ? discountPercent : undefined,
      offerType: offerType ?? undefined,
    });
    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setClaimed(true);
  }

  // Built client-side because it needs the live selected plan baked in --
  // the claim already lands in plan_claims either way; this is the
  // additional, optional fast-path a tenant can tap themselves, same
  // pattern as PlanPicker/SuggestTemplateDialog's WhatsApp buttons.
  const waLines = [
    t('whatsappPrefix'),
    '',
    t('whatsappPlanLine', {
      plan: selectedPlan.name,
      interval: intervalLabel,
      price: selectedPrice.display,
    }),
  ];
  if (tenantName) waLines.push(`${t('whatsappAccountLabel')}: ${tenantName}`);
  waLines.push('', t('whatsappReachOutNote'));
  const whatsappHref = whatsappLink(waLines.join('\n'));

  // Single Story: a one-time, pay-as-you-go story credit -- not a
  // subscription, so it has no monthly/annual split and deliberately
  // never takes a discount (the 40% Founding Member rate is a cap-of-20
  // offer on the Family/Family Plus SUBSCRIPTION plans above, not on
  // this). Still follows the same currency toggle as those plans and
  // the same "claim via WhatsApp, no real checkout yet" pattern as the
  // rest of this card -- but doesn't go through claimPlanAction /
  // plan_claims, since that table's billing_interval column only
  // accepts 'monthly' or 'annual' (see migration 0057), neither of
  // which fits a one-time purchase.
  const singleStoryPrice = formatCurrency(currency === 'USD' ? 1500 : singleStoryPriceAedCents, currency);
  const singleStoryWhatsappHref = whatsappLink(
    t('singleStory.whatsappMessage', { price: singleStoryPrice }),
  );
  const singleStoryFeatures = t.raw('singleStory.features') as string[];
  const singleStoryCard = (
    <div className="mt-4 rounded-xl2 border border-[rgb(var(--color-border))] p-4">
      <CardTitle className="text-base">{t('singleStory.title')}</CardTitle>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="font-display text-2xl text-lagoon-400">{singleStoryPrice}</span>
        <span className="text-sm text-ink-500">{t('singleStory.priceSuffix')}</span>
      </div>
      <p className="mt-1 text-xs text-ink-500">{t('singleStory.caption')}</p>
      <ul className="mt-3 space-y-1 text-xs text-ink-600">
        {singleStoryFeatures.map((feature) => (
          <li key={feature} className="flex items-start gap-1.5">
            <span aria-hidden="true">•</span>
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      {singleStoryWhatsappHref && (
        <a
          href={singleStoryWhatsappHref}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-block text-sm font-medium text-lagoon-600"
        >
          {t('singleStory.whatsappCta')}
        </a>
      )}
    </div>
  );

  if (claimed) {
    return (
      <>
        <div className="rounded-xl2 border border-lagoon-700/50 bg-lagoon-900/15 p-6">
          <p className="font-display text-lg text-ink-900">
            {t('claimedTitle', { plan: selectedPlan.name, interval: intervalLabel })}
          </p>
          <p className="mt-2 text-sm text-ink-600">{t('claimedBody')}</p>
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block text-sm font-medium text-lagoon-600"
            >
              {t('whatsappCta')}
            </a>
          )}
        </div>
        {singleStoryCard}
      </>
    );
  }

  return (
    <>
      <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6">
        <p className="font-display text-lg text-ink-900">{t('title')}</p>
        <p className="mt-1 text-sm text-ink-600">{t('body')}</p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label={shared('billingToggleLabel')}
            className="inline-flex rounded-xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] p-1"
          >
            {(['annual', 'monthly'] as const).map((interval) => (
              <button
                key={interval}
                type="button"
                onClick={() => setBillingInterval(interval)}
                aria-pressed={billingInterval === interval}
                className={`focus-ring rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  billingInterval === interval
                    ? 'bg-lagoon-600 text-white'
                    : 'text-ink-500 hover:text-ink-800'
                }`}
              >
                {interval === 'annual' ? shared('billingAnnual') : shared('billingMonthly')}
              </button>
            ))}
          </div>

          {hasDiscount && (
            // Fixed saffron chip, outside both toggle pills.
            // Shown for whichever interval currently has a discount --
            // e.g. a founding member's monthly rate only lights up here
            // when they were partner-referred, same matrix as annual.
            <span className="rounded-full bg-saffron-400 px-2 py-0.5 text-[11px] font-semibold text-ink-900">
              {shared('annualSavingsBadge', { percent: discountPercent })}
            </span>
          )}

          <div
            role="group"
            aria-label={shared('currencyToggleLabel')}
            className="inline-flex rounded-xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] p-1"
          >
            {(['USD', 'AED'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                aria-pressed={currency === c}
                className={`focus-ring rounded-lg px-3 py-1 text-xs font-semibold uppercase tracking-wide transition-colors ${
                  currency === c ? 'bg-lagoon-600 text-white' : 'text-ink-500 hover:text-ink-800'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label={t('choosePlanLabel')}
          className="mt-4 grid gap-3 sm:grid-cols-2"
        >
          {plans.map((plan) => {
            const price = priceFor(plan);
            const isSelected = plan.key === selectedPlan.key;
            return (
              <button
                key={plan.key}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => setSelectedPlanKey(plan.key)}
                className={`focus-ring rounded-xl2 border p-4 text-start transition-colors ${
                  isSelected
                    ? 'border-lagoon-500 bg-lagoon-900/15 ring-1 ring-lagoon-500'
                    : 'border-[rgb(var(--color-border))] hover:border-lagoon-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">{plan.name}</CardTitle>
                  {isSelected && <Badge tone="success">{t('selectedBadge')}</Badge>}
                </div>
                <div className="mt-2 flex items-baseline gap-1">
                  <span className="font-display text-2xl text-lagoon-400">{price.display}</span>
                  <span className="text-sm text-ink-500">{price.perYearOrMonth}</span>
                </div>
                <p className="mt-1 text-xs text-ink-500">
                  {shared('storiesPerMonth', { count: plan.stories_per_month })}
                </p>
              </button>
            );
          })}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-sm text-coral-600">
            {error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={handleClaim} isLoading={pending} disabled={pending}>
            {hasDiscount
              ? t('claimAnnualCta', { percent: discountPercent, price: selectedPrice.display })
              : t('choosePlanCta', { price: selectedPrice.display })}
          </Button>
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium text-lagoon-600"
            >
              {t('whatsappAltCta')}
            </a>
          )}
        </div>
        <p className="mt-3 text-xs text-ink-500">{t('trustNote')}</p>
      </div>
      {singleStoryCard}
    </>
  );
}
