import { useTranslations } from 'next-intl';

/**
 * Shown instead of a discount/countdown for a non-partner tenant once
 * the Founding Member cap has closed -- no offer_countdowns row exists
 * for this case at all, just a light static nudge. See
 * resolveDiscountPercent's standing-rate gate in src/lib/domain/billing.ts.
 */
export function PricingUrgencyNotice() {
  const t = useTranslations('dashboard.offerCountdown');
  return <p className="text-xs text-ink-500">{t('urgencyNotice')}</p>;
}
