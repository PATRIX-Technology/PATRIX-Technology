'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

type Currency = 'USD' | 'AED';
type BillingInterval = 'annual' | 'monthly';

type PlanRow = {
  key: string;
  name: string;
  price_annual_cents: number;
  price_monthly_cents: number;
  stories_per_month: number;
};

// Fixed USD->AED peg used everywhere on this page (~3.6725 AED/USD, the
// same rate `plans.price_*_cents` for the `_aed` rows were originally
// derived from). AED is now computed directly from the already-discounted
// USD figure shown to the buyer, rounded to the nearest whole AED, rather
// than read from a separately-maintained AED plans row -- that older
// approach drifted by a whole AED on Family Plus Annual (627 vs. the
// correct 628) because discounting happened AFTER rounding the original
// AED price to the nearest 5. Converting last, from the exact USD cents,
// is what keeps every AED figure on this page locked to its USD figure.
// See docs/DECISIONS.md "Lock AED pricing equivalents to the displayed
// USD price".
const AED_PER_USD = 3.6725;

function toDisplayCents(usdCents: number, currency: Currency): number {
  if (currency === 'USD') return usdCents;
  return Math.round((usdCents / 100) * AED_PER_USD) * 100;
}

function formatCurrency(cents: number, currency: Currency): string {
  const amount = Math.round(cents / 100);
  return currency === 'AED' ? `AED ${amount}` : `$${amount}`;
}

function formatMonthlyEquivalent(annualCents: number, currency: Currency): string {
  const amount = Math.round((annualCents / 12 / 100) * 100) / 100;
  const formatted = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return currency === 'AED' ? `AED ${formatted}` : `$${formatted}`;
}

export function PricingPlans({ plans, discountPercent }: { plans: PlanRow[]; discountPercent: number }) {
  const t = useTranslations('marketing.foundingMember');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('annual');
  const hasDiscount = discountPercent > 0;

  if (!plans || plans.length === 0) return null;

  return (
    <div className="mt-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label={t('billingToggleLabel')}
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
              {interval === 'annual' ? t('billingAnnual') : t('billingMonthly')}
              {interval === 'annual' && hasDiscount && (
                // Deliberately a fixed saffron chip in BOTH toggle states (not
                // conditional on `billingInterval === 'annual'` like the rest
                // of this button's styling) -- when that state applied
                // `bg-white/20 text-white`, this badge rendered the same
                // white as the "Annual" label right next to it and the two
                // read as one run of text. A solid, non-conditional color
                // keeps "Save {percent}%" visually distinct from "Annual" no
                // matter which toggle state is active.
                <span className="rounded-full bg-saffron-400 px-1.5 py-0.5 text-[10px] font-semibold normal-case text-ink-900">
                  {t('annualSavingsBadge', { percent: discountPercent })}
                </span>
              )}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label={t('currencyToggleLabel')}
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

      <div className="grid gap-3 sm:grid-cols-2">
        {plans.map((plan) => {
          if (billingInterval === 'monthly') {
            return (
              <div key={plan.key} className="rounded-xl2 border border-[rgb(var(--color-border))] p-4">
                <CardTitle className="text-base">{plan.name}</CardTitle>
                <div className="mt-2 flex items-baseline gap-1">
                  <span className="font-display text-2xl text-lagoon-400">
                    {formatCurrency(toDisplayCents(plan.price_monthly_cents, currency), currency)}
                  </span>
                  <span className="text-sm text-ink-500">{t('priceSuffixMonthly')}</span>
                </div>
                <p className="mt-1 text-xs text-ink-500">
                  {t('storiesPerMonth', { count: plan.stories_per_month })}
                </p>
                <p className="mt-1 text-xs text-ink-500">{t('monthlyCaption')}</p>
                <p className="mt-1 text-xs text-ink-500">{t('regenerationsNote')}</p>
              </div>
            );
          }

          // Discount first, in exact USD cents, THEN convert to the
          // display currency -- see the AED_PER_USD comment above for why
          // this order (and not converting the original price, then
          // discounting) is what keeps AED locked to the shown USD price.
          const discountedUsdCents = hasDiscount
            ? Math.round((plan.price_annual_cents * (100 - discountPercent)) / 100)
            : plan.price_annual_cents;
          const savedUsdCents = plan.price_annual_cents - discountedUsdCents;
          const storiesPerYear = plan.stories_per_month * 12;

          return (
            <div key={plan.key} className="rounded-xl2 border border-[rgb(var(--color-border))] p-4">
              <CardTitle className="text-base">{plan.name}</CardTitle>
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                {hasDiscount && (
                  <span className="text-sm text-ink-400 line-through">
                    {formatCurrency(toDisplayCents(plan.price_annual_cents, currency), currency)}
                    {t('priceSuffix')}
                  </span>
                )}
                <span className="font-display text-2xl text-lagoon-400">
                  {formatCurrency(toDisplayCents(discountedUsdCents, currency), currency)}
                  {t('priceSuffix')}
                </span>
                {hasDiscount && <Badge tone="success">{t('discountBadge', { percent: discountPercent })}</Badge>}
              </div>
              <p className="mt-1 text-xs text-ink-500">
                {t('perMonthEquivalent', {
                  amount: formatMonthlyEquivalent(toDisplayCents(discountedUsdCents, currency), currency),
                })}
              </p>
              <p className="mt-1 text-xs text-ink-500">
                {t('storiesPerYear', { count: storiesPerYear })}
                {hasDiscount &&
                  ` • ${t('save', { amount: formatCurrency(toDisplayCents(savedUsdCents, currency), currency) })}`}
              </p>
              <p className="mt-1 text-xs text-ink-500">{t('regenerationsNote')}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
