'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CardTitle } from '@/components/ui/Card';

type Currency = 'USD' | 'AED';

type PlanRow = {
  key: string;
  name: string;
  price_annual_cents: number;
  stories_per_month: number;
};

function formatCurrency(cents: number, currency: Currency): string {
  const amount = Math.round(cents / 100);
  return currency === 'AED' ? `AED ${amount}` : `$${amount}`;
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
  const currencies = (['USD', 'AED'] as const).filter((c) => plansByCurrency[c].length > 0);
  const plans = plansByCurrency[currency];

  if (!plans || plans.length === 0) return null;

  return (
    <div className="mt-5">
      {currencies.length > 1 && (
        <div
          role="group"
          aria-label={t('currencyToggleLabel')}
          className="mb-3 inline-flex rounded-xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] p-1"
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
      <div className="grid gap-3 sm:grid-cols-2">
        {plans.map((plan) => {
          const discountedCents = Math.round((plan.price_annual_cents * (100 - discountPercent)) / 100);
          const savedCents = plan.price_annual_cents - discountedCents;
          const storiesPerYear = plan.stories_per_month * 12;
          return (
            <div key={plan.key} className="rounded-xl2 border border-[rgb(var(--color-border))] p-4">
              <CardTitle className="text-base">{plan.name}</CardTitle>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-sm text-ink-400 line-through">
                  {formatCurrency(plan.price_annual_cents, currency)}
                  {t('priceSuffix')}
                </span>
                <span className="font-display text-2xl text-lagoon-400">
                  {formatCurrency(discountedCents, currency)}
                  {t('priceSuffix')}
                </span>
              </div>
              <p className="mt-1 text-xs text-ink-500">
                {t('save', { amount: formatCurrency(savedCents, currency) })} •{' '}
                {t('storiesPerYear', { count: storiesPerYear })}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
