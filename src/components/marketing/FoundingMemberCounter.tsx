import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { getFoundingMemberStatusAction } from '@/lib/actions/founding-member';
import { whatsappLink } from '@/lib/config/contact';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { FoundingMemberWaitlistForm } from './FoundingMemberWaitlistForm';

/**
 * Public-facing Founding Member section: the real two-stage offer (free
 * story + 40% off for the first 20 spots, 40% off only once they're
 * claimed), a live spots counter, a WhatsApp CTA, and the zero-AI-cost
 * waitlist once spots run out. Deliberately shows no dollar pricing --
 * just the live counter/stage framing -- so a cold visitor tries the
 * product before seeing numbers; exact plan pricing only appears after
 * sign-up on the family dashboard home, once they've claimed their free
 * story (or immediately if the 20-spot cap is already full), via
 * PlanClaimCard. See docs discussion: "pricing only after registering
 * and creating the free pilot story".
 */
export async function FoundingMemberCounter({ locale }: { locale: string }) {
  const t = await getTranslations('marketing.foundingMember');
  const status = await getFoundingMemberStatusAction();
  if ('error' in status) return null;

  return (
    <Card>
      <Badge tone="warning">{t('badge', { remaining: status.remaining, cap: status.cap })}</Badge>
      <h2 className="mt-4 font-display text-2xl leading-tight text-ink-900 md:text-3xl">{t('headline')}</h2>
      <p className="mt-3 max-w-2xl text-ink-600">{t('subheadline')}</p>
      <ul className="mt-3 max-w-2xl space-y-1.5 text-sm text-ink-600">
        {[t('heroBullet1'), t('heroBullet2'), t('heroBullet3')].map((bullet) => (
          <li key={bullet} className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-lagoon-600" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>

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
