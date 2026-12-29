import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { PartnerApplyForm } from '@/components/partner/PartnerApplyForm';
import { Accordion } from '@/components/ui/Accordion';
import { isLocale, type Locale } from '@/i18n/config';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbJsonLd, JsonLdScript } from '@/lib/seo/json-ld';

const TITLE: Record<Locale, string> = {
  en: 'Apply to the Ownly Partner Program',
  ar: 'قدّم طلبًا للانضمام إلى برنامج شركاء أونلي',
};

// Home > Apply -- skips the /partner middle node deliberately: that's an
// authenticated sign-in gate (see robots.ts), not a browsable category
// page, so it has no business as a breadcrumb link.
const BREADCRUMB_NAMES: Record<Locale, { home: string; page: string }> = {
  en: { home: 'Ownly', page: 'Apply to the Partner Program' },
  ar: { home: 'أونلي', page: 'قدّم طلبًا للانضمام إلى برنامج الشركاء' },
};

const DESCRIPTION: Record<Locale, string> = {
  en: 'Earn 12% commission on every new subscriber or Single Story purchase you refer, and 6% on every renewal, paid monthly.',
  ar: 'اكسب عمولة 12% على كل مشترك جديد أو عملية شراء قصة واحدة تحيلها، و6% على كل تجديد، تُدفع شهريًا.',
};

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return buildPageMetadata({
    locale,
    path: '/partner/apply',
    title: TITLE,
    description: DESCRIPTION,
  });
}

export default async function PartnerApplyPage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  const names = BREADCRUMB_NAMES[locale];

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 md:p-10">
      <JsonLdScript
        data={buildBreadcrumbJsonLd(locale, [
          { name: names.home, path: '' },
          { name: names.page, path: '/partner/apply' },
        ])}
      />
      <PartnerApplyForm />
      <PartnerApplyFaq />
    </div>
  );
}

function PartnerApplyFaq() {
  const t = useTranslations('partner.applyFaq');
  return (
    <section>
      <h2 className="mb-4 font-display text-xl text-ink-900">{t('heading')}</h2>
      <Accordion items={t.raw('items')} />
    </section>
  );
}
