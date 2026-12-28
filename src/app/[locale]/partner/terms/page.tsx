import { use } from 'react';
import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/Card';
import { HomeLink } from '@/components/brand/HomeLink';
import { Logo } from '@/components/brand/Logo';
import { isLocale, type Locale } from '@/i18n/config';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbJsonLd, JsonLdScript } from '@/lib/seo/json-ld';

const TITLE: Record<Locale, string> = {
  en: 'Partner Program Terms | Ownly',
  ar: 'شروط برنامج الشركاء | أونلي',
};

// Home > Terms -- skips the /partner middle node deliberately: that's an
// authenticated sign-in gate (see robots.ts), not a browsable category
// page, so it has no business as a breadcrumb link.
const BREADCRUMB_NAMES: Record<Locale, { home: string; page: string }> = {
  en: { home: 'Ownly', page: 'Partner Program Terms' },
  ar: { home: 'أونلي', page: 'شروط برنامج الشركاء' },
};

const DESCRIPTION: Record<Locale, string> = {
  en: 'Commission rates, payout schedule, and the full terms governing the Ownly Partner Program.',
  ar: 'نسب العمولة وجدول الدفع والشروط الكاملة التي تحكم برنامج شركاء أونلي.',
};

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return buildPageMetadata({
    locale,
    path: '/partner/terms',
    title: TITLE,
    description: DESCRIPTION,
  });
}

// Public page, reachable signed-out -- it's linked from the /partner/apply
// checkbox before an applicant has any account at all. Same Card +
// sections-array pattern as /legal/page.tsx, just a single document
// instead of a tabbed set, since there's only one document here.
export default function PartnerTermsPage(props: { params: Promise<{ locale: string }> }) {
  const params = use(props.params);
  const t = useTranslations('partnerTerms');
  const locale = isLocale(params.locale) ? params.locale : 'en';
  const names = BREADCRUMB_NAMES[locale];

  return (
    <main className="min-h-screen px-4 py-12">
      <JsonLdScript
        data={buildBreadcrumbJsonLd(locale, [
          { name: names.home, path: '' },
          { name: names.page, path: '/partner/terms' },
        ])}
      />
      <div className="mx-auto max-w-3xl">
        <HomeLink
          locale={params.locale}
          className="focus-ring mb-8 inline-flex items-center gap-2.5 font-display text-lg text-ink-900"
        >
          <Logo size={24} />
          <span>{t('title')}</span>
        </HomeLink>

        <h1 className="sr-only">{t('title')}</h1>
        <p className="mb-2 text-ink-600">{t('intro')}</p>
        <p className="mb-8 text-sm text-ink-500">{t('lastUpdated')}</p>

        <Card>
          <div className="space-y-6">
            {t.raw('sections').map((section: { heading: string; body: string }) => (
              <section key={section.heading}>
                <h2 className="mb-1.5 font-display text-base text-ink-900">{section.heading}</h2>
                <p className="text-sm leading-relaxed text-ink-600">{section.body}</p>
              </section>
            ))}
          </div>
        </Card>
      </div>
    </main>
  );
}
