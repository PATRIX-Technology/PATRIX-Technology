import { use } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/Card';
import { Accordion } from '@/components/ui/Accordion';
import { HomeLink } from '@/components/brand/HomeLink';
import { Logo } from '@/components/brand/Logo';
import { isLocale, type Locale } from '@/i18n/config';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbJsonLd, JsonLdScript } from '@/lib/seo/json-ld';

type FaqTab = 'families' | 'nurseries';
const TABS: FaqTab[] = ['families', 'nurseries'];

const HOME_NAME: Record<Locale, string> = { en: 'Ownly', ar: 'أونلي' };

const TITLE: Record<Locale, string> = {
  en: 'FAQ — Families & Nurseries | Ownly',
  ar: 'الأسئلة الشائعة — للعائلات والحضانات | أونلي',
};

const DESCRIPTION: Record<Locale, string> = {
  en: 'Answers about how Ownly personalizes stories, page regeneration, printing and shipping, and how nurseries can order for their classrooms.',
  ar: 'إجابات حول كيفية تخصيص أونلي للقصص، وإعادة إنشاء الصفحات، والطباعة والشحن، وكيف يمكن للحضانات الطلب لفصولها.',
};

// Public page, same tab-in-URL pattern as /legal -- each audience's FAQ
// is independently linkable (the homepage footer links straight here,
// marketing can deep-link ?tab=nurseries) and nothing needs client JS
// to render.
export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return buildPageMetadata({ locale, path: '/faq', title: TITLE, description: DESCRIPTION });
}

export default function FaqPage(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const searchParams = use(props.searchParams);
  const params = use(props.params);
  const t = useTranslations('faqPage');
  const activeTab: FaqTab = TABS.includes(searchParams.tab as FaqTab)
    ? (searchParams.tab as FaqTab)
    : 'families';
  const locale = isLocale(params.locale) ? params.locale : 'en';

  return (
    <main className="min-h-screen px-4 py-12">
      <JsonLdScript
        data={buildBreadcrumbJsonLd(locale, [
          { name: HOME_NAME[locale], path: '' },
          { name: t('title'), path: '/faq' },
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

        <p className="mb-8 text-ink-600">{t('intro')}</p>

        <div
          className="mb-8 inline-flex flex-wrap gap-1 rounded-xl border border-[rgb(var(--color-border))] p-1"
          role="tablist"
          aria-label={t('title')}
        >
          {TABS.map((tab) => (
            <Link
              key={tab}
              href={`/${params.locale}/faq?tab=${tab}`}
              role="tab"
              aria-selected={activeTab === tab}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
                activeTab === tab ? 'bg-lagoon-600 text-white' : 'text-ink-600 hover:bg-ink-100'
              }`}
            >
              {t(`tabs.${tab}`)}
            </Link>
          ))}
        </div>

        <Card>
          <h1 className="mb-4 font-display text-2xl text-ink-900">{t(`${activeTab}.heading`)}</h1>
          <Accordion items={t.raw(`${activeTab}.items`)} />
        </Card>
      </div>
    </main>
  );
}
