import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { getFoundingMemberStatusAction } from '@/lib/actions/founding-member';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { PricingPlans } from './PricingPlans';

/**
 * The ONE pricing section on the public home page -- purely informational,
 * no lead-capture form and no plan selection required before signing up
 * (the free first story comes before any plan/payment choice). Family /
 * Family Plus cards + the monthly/annual and USD/AED toggles are the same
 * PricingPlans component the Founding Member claim flow uses, so pricing
 * never drifts between the two. The Founding Member program itself only
 * appears here as a single subtle counter line -- its full two-stage offer,
 * claim flow, and waitlist live after sign-up on the dashboard.
 */
export async function HomeOffersSection({ locale }: { locale: string }) {
  const t = await getTranslations('marketing.offers');
  const shared = await getTranslations('marketing.foundingMember');
  const status = await getFoundingMemberStatusAction();
  const discountPercent = 'error' in status ? 0 : status.discountPercent;

  const supabase = await createSupabaseServerClient();
  const { data: plans } = await supabase
    .from('plans')
    .select('key, name, price_annual_cents, price_monthly_cents, stories_per_month')
    .eq('audience', 'family')
    .eq('currency', 'USD')
    .eq('is_active', true)
    .order('price_annual_cents', { ascending: true });

  return (
    <div
      id="pricing"
      className="scroll-mt-20 rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6 md:p-8"
    >
      <h2 className="font-display text-2xl text-ink-900 md:text-3xl">{t('title')}</h2>
      <p className="mt-2 max-w-2xl text-ink-600">{t('body')}</p>

      <PricingPlans plans={plans ?? []} discountPercent={discountPercent} />

      {!('error' in status) && (
        <p className="mt-5 text-center text-xs text-ink-500">
          ✦ {shared('badge', { remaining: status.remaining, cap: status.cap })} —{' '}
          <Link href={`/${locale}/family/sign-up`} className="font-medium text-lagoon-600 hover:underline">
            {t('foundingMemberCta')}
          </Link>
        </p>
      )}
    </div>
  );
}
