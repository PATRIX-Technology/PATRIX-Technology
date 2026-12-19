'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { submitPlanInterestAction } from '@/lib/actions/plan-interest';
import { whatsappLink } from '@/lib/config/contact';
import { CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';

type Currency = 'USD' | 'AED';
type BillingInterval = 'annual' | 'monthly';

type PlanRow = {
  key: string;
  name: string;
  price_annual_cents: number;
  price_monthly_cents: number;
  stories_per_month: number;
};

// Deliberately duplicated from PricingPlans.tsx rather than imported --
// PricingPlans backs the Founding Member section (its pricing math is
// explicitly protected), so this picker keeps its own copy of the same
// pure peg/format helpers instead of sharing a module with it.
const AED_PER_USD = 3.6725;

function toDisplayCents(usdCents: number, currency: Currency): number {
  if (currency === 'USD') return usdCents;
  return Math.round((usdCents / 100) * AED_PER_USD) * 100;
}

function formatCurrency(cents: number, currency: Currency): string {
  const amount = Math.round(cents / 100);
  return currency === 'AED' ? `AED ${amount}` : `$${amount}`;
}

/**
 * Pre-Stripe "choose your exact plan" picker, shown on the dashboard
 * Billing tab AFTER sign-up (see src/app/[locale]/(dashboard)/dashboard/
 * billing/page.tsx) -- not on the public home page, which stays a
 * friction-free free-story funnel with only an informational pricing
 * section (HomeOffersSection). Lets a signed-up user pick a plan +
 * billing interval + currency and ask to be contacted, since
 * FEATURE_BILLING is off and there is no live self-serve checkout for
 * consumer plans yet (see src/app/api/billing/checkout/route.ts and
 * migration 0056_plan_interest_leads). Monthly requests get a plain
 * "we'll reach out" confirmation; annual requests additionally claim the
 * live founding discount, worded as a claim rather than an instant
 * charge, since no payment happens here.
 */
export function PlanPicker({
  plans,
  discountPercent,
  locale,
}: {
  plans: PlanRow[];
  discountPercent: number;
  locale: string;
}) {
  const t = useTranslations('marketing.planPicker');
  const shared = useTranslations('marketing.foundingMember');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('annual');
  const [selectedPlanKey, setSelectedPlanKey] = useState<string | undefined>(plans[0]?.key);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!plans || plans.length === 0) return null;
  // plans.length > 0 is already guaranteed above; noUncheckedIndexedAccess
  // still types plans[0] as possibly undefined, so assert it here.
  const selectedPlan = plans.find((plan) => plan.key === selectedPlanKey) ?? plans[0]!;
  const hasDiscount = billingInterval === 'annual' && discountPercent > 0;

  function priceFor(plan: PlanRow): { display: string; perYearOrMonth: string } {
    if (billingInterval === 'monthly') {
      return {
        display: formatCurrency(toDisplayCents(plan.price_monthly_cents, currency), currency),
        perYearOrMonth: shared('priceSuffixMonthly'),
      };
    }
    const discountedUsdCents = hasDiscount
      ? Math.round((plan.price_annual_cents * (100 - discountPercent)) / 100)
      : plan.price_annual_cents;
    return {
      display: formatCurrency(toDisplayCents(discountedUsdCents, currency), currency),
      perYearOrMonth: shared('priceSuffix'),
    };
  }

  async function handleSubmit() {
    setPending(true);
    setError(null);
    const result = await submitPlanInterestAction({
      name,
      email,
      whatsapp,
      planKey: selectedPlan.key,
      billingInterval,
      currency,
      locale,
    });
    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setSubmitted(true);
  }

  const selectedPrice = priceFor(selectedPlan);

  // Built client-side (not a single translated string) because it needs the
  // live selected plan/interval/price baked in -- the submitted form already
  // lands in plan_interest_leads for the founder to see in the Owner Portal
  // (see src/app/[locale]/owner/plan-interest/page.tsx); this is the
  // additional, optional fast-path a visitor can tap themselves, same pattern
  // as SuggestTemplateDialog's WhatsApp button.
  function buildWhatsappMessage(includeContact: boolean): string {
    const intervalLabel = billingInterval === 'annual' ? shared('billingAnnual') : shared('billingMonthly');
    const lines = [
      t('whatsappPrefix'),
      '',
      t('whatsappPlanLine', { plan: selectedPlan.name, interval: intervalLabel, price: selectedPrice.display }),
    ];
    if (includeContact && name) lines.push(`${t('nameLabel')}: ${name}`);
    if (includeContact && email) lines.push(`${t('emailLabel')}: ${email}`);
    lines.push('', t('whatsappReachOutNote'));
    return lines.join('\n');
  }
  const whatsappHref = whatsappLink(buildWhatsappMessage(true));
  const whatsappAltHref = whatsappLink(buildWhatsappMessage(false));

  return (
    <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6 md:p-8">
      <h2 className="font-display text-2xl text-ink-900 md:text-3xl">{t('title')}</h2>
      <p className="mt-2 max-w-2xl text-ink-600">{t('body')}</p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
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
              className={`focus-ring flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                billingInterval === interval ? 'bg-lagoon-600 text-white' : 'text-ink-500 hover:text-ink-800'
              }`}
            >
              {interval === 'annual' ? shared('billingAnnual') : shared('billingMonthly')}
              {interval === 'annual' && discountPercent > 0 && (
                // Same fixed saffron chip as PricingPlans's toggle fix --
                // always this color, never conditional on the active state,
                // so it never reads as the same run of text as "Annual".
                <span className="rounded-full bg-saffron-400 px-1.5 py-0.5 text-[10px] font-semibold normal-case text-ink-900">
                  {shared('annualSavingsBadge', { percent: discountPercent })}
                </span>
              )}
            </button>
          ))}
        </div>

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

      <div role="radiogroup" aria-label={t('choosePlanLabel')} className="mt-5 grid gap-3 sm:grid-cols-2">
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

      {submitted ? (
        <div className="mt-6 rounded-xl2 border border-lagoon-700/50 bg-lagoon-900/15 p-5 text-center">
          <p className="font-display text-lg text-ink-900">
            {billingInterval === 'annual'
              ? t('successAnnualTitle', { percent: discountPercent })
              : t('successMonthlyTitle')}
          </p>
          <p className="mt-2 text-sm text-ink-600">
            {t('successBody', { plan: selectedPlan.name, price: selectedPrice.display })}
          </p>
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
      ) : (
        <div className="mt-6 rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] p-5">
          <p className="text-sm font-semibold text-ink-800">
            {billingInterval === 'annual' ? t('claimAnnualTitle', { percent: discountPercent }) : t('requestMonthlyTitle')}
          </p>
          <p className="mt-1 text-sm text-ink-600">
            {t('formBody', { plan: selectedPlan.name, price: selectedPrice.display })}
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <TextField
              name="name"
              label={t('nameLabel')}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={pending}
            />
            <TextField
              name="email"
              type="email"
              label={t('emailLabel')}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={pending}
            />
            <div className="sm:col-span-2">
              <TextField
                name="whatsapp"
                type="tel"
                label={t('whatsappLabel')}
                value={whatsapp}
                onChange={(event) => setWhatsapp(event.target.value)}
                disabled={pending}
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-coral-600">
              {error}
            </p>
          )}
          <div className="mt-4">
            <Button onClick={handleSubmit} isLoading={pending} disabled={pending || !name || !email}>
              {billingInterval === 'annual'
                ? t('submitAnnual', { percent: discountPercent, price: selectedPrice.display })
                : t('submitMonthly', { price: selectedPrice.display })}
            </Button>
          </div>
          <p className="mt-3 text-xs text-ink-500">{t('trustNote')}</p>
          {whatsappAltHref && (
            <a
              href={whatsappAltHref}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-sm font-medium text-lagoon-600"
            >
              {t('whatsappAltCta')}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
