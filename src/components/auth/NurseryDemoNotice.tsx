import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';

/**
 * Nurseries don't self-serve sign up any more — see docs/DECISIONS.md
 * "Close nursery self-signup, demo-only flow". `variant="card"` replaces
 * the whole /sign-up page; `variant="inline"` is the one-line nudge on
 * /sign-in and /family/sign-up for a visitor who clicks through looking
 * for an organisation option that no longer exists there.
 */
export function NurseryDemoNotice({
  locale,
  variant,
  className = '',
}: {
  locale: string;
  variant: 'card' | 'inline';
  className?: string;
}) {
  const t = useTranslations('auth.nurseryNote');
  const demoHref = `/${locale}#demo-request`;

  if (variant === 'inline') {
    return (
      <p className={`text-sm text-ink-500 ${className}`}>
        {t('title')}{' '}
        <Link href={demoHref} className="font-medium text-lagoon-600">
          {t('cta')}
        </Link>
      </p>
    );
  }

  return (
    <div className={`rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6 text-center ${className}`}>
      <h1 className="mb-2 font-display text-2xl text-ink-900">{t('title')}</h1>
      <p className="mb-6 text-sm text-ink-600">{t('body')}</p>
      <Link href={demoHref}>
        <Button size="lg">{t('cta')}</Button>
      </Link>
    </div>
  );
}
