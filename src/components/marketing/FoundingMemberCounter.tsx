import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { getFoundingMemberStatusAction } from '@/lib/actions/founding-member';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { whatsappLink } from '@/lib/config/contact';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { FoundingMemberWaitlistForm } from './FoundingMemberWaitlistForm';

function formatUsd(cents: number): string {
  return `$${Math.round(cents / 100)}`;
}

/**
 * Public-facing Founding Member section: the real two-stage offer (free
 * story + 40% off for the first 20 spots, 40% off only once they're
 * claimed), a live spots counter, side-by-side annual pricing with the
 * discount applied, a WhatsApp CTA, and the zero-AI-cost waitlist once
 * spots run out. Pricing is read live from `plans` + the program's own
 * discount_percent (never hardcoded) so this never drifts from what
 * checkout actually charges -- see src/app/api/billing/checkout/route.ts.
 * The actual claim happens after sign-up, on the family dashboard home
 * (FoundingMemberClaimCard) -- claiming requires a signed-in session
 * either way, since it's tied to a specific tenant.
 */
export async function FoundingMemberCounter({ locale }: { locale: string }) {
  const t = await getTranslations('marketing.foundingMember');
  const status = await getFoundingMemberStatusAction();
  if ('error' in status) return null;

  const supabase = await createSupabaseServerClient();
  const { data: plans } = await supabase
    .from('plans')
    .select('key, name, price_annual_cents, stories_per_month')
    .eq('audience', 'family')
    .eq('currency', 'USD')
    .eq('is_active', true)
    .order('price_annual_cents', { ascending: true });

  return (
    <Card>
      <Badge tone="warning">{t('badge')}</Badge>
      <h2 className="mt-4 font-display text-2xl leading-tight text-ink-900 md:text-3xl">{t('headline')}</h2>
      <p className="mt-3 max-w-2xl text-ink-600">{t('subheadline')}</p>

      {/* Live spots indicator -- a plain-flow fill bar fills from the
          inline-start edge in both directions automatically, so no
          RTL-specific positioning is needed here. */}
      <div className="mt-6">
        <p className="text-sm font-medium text-ink-700">
          {status.isOpen
            ? t('spotsOpen', { remaining: status.remaining, cap: status.cap })
            : t('spotsFull', { cap: status.cap })}
        </p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ink-100">
          <div
            className="h-full rounded-full bg-lagoon-600"
            style={{ width: `${Math.min(100, Math.round((status.claimed / Math.max(status.cap, 1)) * 100))}%` }}
          />
        </div>
      </div>

      {/* Two-stage offer: which one is "active" follows status.isOpen. */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div
          className={`rounded-xl2 border p-4 ${
            status.isOpen ? 'border-lagoon-700/50 bg-lagoon-900/15' : 'border-[rgb(var(--color-border))] opacity-60'
          }`}
        >
          <p className="text-sm font-semibold text-ink-800">{t('stage1Title')}</p>
          <p className="mt-1 text-sm text-ink-600">{t('stage1Body')}</p>
        </div>
        <div
          className={`rounded-xl2 border p-4 ${
            !status.isOpen ? 'border-lagoon-700/50 bg-lagoon-900/15' : 'border-[rgb(var(--color-border))] opacity-60'
          }`}
        >
          <p className="text-sm font-semibold text-ink-800">{t('stage2Title')}</p>
          <p className="mt-1 text-sm text-ink-600">{t('stage2Body')}</p>
        </div>
      </div>

      {/* Side-by-side annual pricing, discount applied live. */}
      {plans && plans.length > 0 && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {plans.map((plan) => {
            const discountedCents = Math.round((plan.price_annual_cents * (100 - status.discountPercent)) / 100);
            const savedCents = plan.price_annual_cents - discountedCents;
            const storiesPerYear = plan.stories_per_month * 12;
            return (
              <div key={plan.key} className="rounded-xl2 border border-[rgb(var(--color-border))] p-4">
                <CardTitle className="text-base">{plan.name}</CardTitle>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-sm text-ink-400 line-through">
                    {formatUsd(plan.price_annual_cents)}
                    {t('priceSuffix')}
                  </span>
                  <span className="font-display text-2xl text-lagoon-400">
                    {formatUsd(discountedCents)}
                    {t('priceSuffix')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-500">
                  {t('save', { amount: formatUsd(savedCents) })} • {t('storiesPerYear', { count: storiesPerYear })}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {status.isOpen ? (
        <div className="mt-6">
          <Link href={`/${locale}/family/sign-up`}>
            <Button size="lg">{t('cta')}</Button>
          </Link>
        </div>
      ) : (
        <div className="mt-6">
          <FoundingMemberWaitlistForm />
        </div>
      )}

      {whatsappLink(t('whatsappMessage')) && (
        <a
          href={whatsappLink(t('whatsappMessage')) as string}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-block text-sm font-medium text-lagoon-600"
        >
          {t('whatsappCta')}
        </a>
      )}

      <p className="mt-4 text-xs text-ink-500">{t('trustNote')}</p>
    </Card>
  );
}
