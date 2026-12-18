'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { whatsappLink } from '@/lib/config/contact';

type Currency = 'USD' | 'AED';
type BillingInterval = 'annual' | 'monthly';

type PlanRow = {
  key: string;
  name: string;
  price_annual_cents: number;
  price_monthly_cents: number;
  stories_per_month: number;
};

// The "Single Story" one-time purchase has no backend yet -- no Stripe
// one-time-payment checkout, no story-credit provisioning. It's a real
// future product (see docs/DECISIONS.md "Monthly/Annual pricing toggle +
// single-story entry card"), but until that flow exists its price lives
// here as display-only figures rather than a `plans` row, and its CTA
// goes to WhatsApp instead of a checkout button -- same AED peg/rounding
// convention as every other price on this page (~3.6725 AED/USD, nearest
// AED 5), which happens to land on a real UAE banknote denomination.
const SINGLE_STORY_PRICE_CENTS: Record<Currency, number> = { USD: 500, AED: 2000 };

function formatCurrency(cents: number, currency: Currency): string {
  const amount = Math.round(cents / 100);
  return currency === 'AED' ? `AED ${amount}` : `$${amount}`;
}

function formatMonthlyEquivalent(annualCents: number, currency: Currency): string {
  const amount = Math.round((annualCents / 12 / 100) * 100) / 100;
  const formatted = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return currency === 'AED' ? `AED ${formatted}` : `$${formatted}`;
}

export function PricingPlans({
  plansByCurrency,
  discountPercent,
}: {
  plansByCurrency: Record<Currency, PlanRow[]>;
  discountPercent: number;
}) {
  const t = useTranslations('marketing.foundingMember');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('annual');
  const currencies = (['USD', 'AED'] as const).filter((c) => plansByCurrency[c].length > 0);
  const plans = plansByCurrency[currency];
  const hasDiscount = discountPercent > 0;

  if (!plans || plans.length === 0) return null;

  const singleStoryWhatsapp = whatsappLink(t('singleStoryWhatsappMessage'));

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
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold normal-case ${
                    billingInterval === 'annual' ? 'bg-white/20 text-white' : 'bg-saffron-500/20 text-saffron-600'
                  }`}
                >
                  {t('annualSavingsBadge', { percent: discountPercent })}
                </span>
              )}
            </button>
          ))}
        </div>

        {currencies.length > 1 && (
          <div
            role="group"
            aria-label={t('currencyToggleLabel')}
            className="inline-flex rounded-xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] p-1"
          >
            {currencies.map((c) => (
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
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {plans.map((plan) => {
          if (billingInterval === 'monthly') {
            return (
              <div key={plan.key} className="rounded-xl2 border border-[rgb(var(--color-border))] p-4">
                <CardTitle className="text-base">{plan.name}</CardTitle>
                <div className="mt-2 flex items-baseline gap-1">
                  <span className="font-display text-2xl text-lagoon-400">
                    {formatCurrency(plan.price_monthly_cents, currency)}
                  </span>
                  <span className="text-sm text-ink-500">{t('priceSuffixMonthly')}</span>
                </div>
                <p className="mt-1 text-xs text-ink-500">
                  {t('storiesPerMonth', {
                    count: plan.stories_per_month,
                    plural: plan.stories_per_month === 1 ? '' : 's',
                  })}
                </p>
                <p className="mt-1 text-xs text-ink-500">{t('monthlyCaption')}</p>
              </div>
            );
          }

          const discountedCents = hasDiscount
            ? Math.round((plan.price_annual_cents * (100 - discountPercent)) / 100)
            : plan.price_annual_cents;
          const savedCents = plan.price_annual_cents - discountedCents;
          const storiesPerYear = plan.stories_per_month * 12;

          return (
            <div key={plan.key} className="rounded-xl2 border border-[rgb(var(--color-border))] p-4">
              <CardTitle className="text-base">{plan.name}</CardTitle>
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                {hasDiscount && (
                  <span className="text-sm text-ink-400 line-through">
                    {formatCurrency(plan.price_annual_cents, currency)}
                    {t('priceSuffix')}
                  </span>
                )}
                <span className="font-display text-2xl text-lagoon-400">
                  {formatCurrency(discountedCents, currency)}
                  {t('priceSuffix')}
                </span>
                {hasDiscount && <Badge tone="success">{t('discountBadge', { percent: discountPercent })}</Badge>}
              </div>
              <p className="mt-1 text-xs text-ink-500">
                {t('perMonthEquivalent', { amount: formatMonthlyEquivalent(discountedCents, currency) })}
              </p>
              <p className="mt-1 text-xs text-ink-500">
                {t('storiesPerYear', { count: storiesPerYear })}
                {hasDiscount && ` • ${t('save', { amount: formatCurrency(savedCents, currency) })}`}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 rounded-xl2 border border-dashed border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))]/60 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div>
          <p className="text-sm font-semibold text-ink-800">{t('singleStoryTitle')}</p>
          <p className="mt-1 text-xs text-ink-500">
            {t('singleStoryBody', { price: formatCurrency(SINGLE_STORY_PRICE_CENTS[currency], currency) })}
          </p>
        </div>
        {singleStoryWhatsapp && (
          <a
            href={singleStoryWhatsapp}
            target="_blank"
            rel="noreferrer"
            className="focus-ring mt-3 inline-block shrink-0 rounded-lg text-sm font-medium text-lagoon-600 hover:text-lagoon-500 sm:mt-0"
          >
            {t('singleStoryCta')}
          </a>
        )}
      </div>
    </div>
  );
}
