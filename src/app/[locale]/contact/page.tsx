import { use } from 'react';
import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { HomeLink } from '@/components/brand/HomeLink';
import { Logo } from '@/components/brand/Logo';
import { CONTACT_EMAIL } from '@/lib/config/contact';
import { ContactForm } from '@/components/marketing/ContactForm';
import { isLocale, type Locale } from '@/i18n/config';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbJsonLd, JsonLdScript } from '@/lib/seo/json-ld';

const TITLE: Record<Locale, string> = {
  en: 'Contact Us — Ownly',
  ar: 'تواصل معنا — أونلي',
};

const BREADCRUMB_NAMES: Record<Locale, { home: string; page: string }> = {
  en: { home: 'Ownly', page: 'Contact Us' },
  ar: { home: 'أونلي', page: 'تواصل معنا' },
};

const DESCRIPTION: Record<Locale, string> = {
  en: 'Have a question about a story, pricing, or your nursery\u2019s account? Email the Ownly team — we usually reply within a few hours during UAE business hours.',
  ar: 'هل لديك سؤال حول قصة أو الأسعار أو حساب حضانتك؟ راسل فريق أونلي عبر البريد الإلكتروني — نرد عادة خلال ساعات قليلة خلال ساعات العمل في الإمارات.',
};

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return buildPageMetadata({ locale, path: '/contact', title: TITLE, description: DESCRIPTION });
}

export default function ContactPage(props: { params: Promise<{ locale: string }> }) {
  const params = use(props.params);
  const t = useTranslations('contactPage');
  const brand = useTranslations('brand');
  const locale = isLocale(params.locale) ? params.locale : 'en';
  const names = BREADCRUMB_NAMES[locale];

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <JsonLdScript
        data={buildBreadcrumbJsonLd(locale, [
          { name: names.home, path: '' },
          { name: names.page, path: '/contact' },
        ])}
      />
      <Card className="w-full max-w-md text-center">
        <span className="mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-lagoon-900/50">
          <Logo size={30} variant="flat" />
        </span>
        <h1 className="mb-3 font-display text-2xl text-ink-900">{t('title')}</h1>
        <p className="mb-6 text-ink-600">{t('body')}</p>

        <a href={`mailto:${CONTACT_EMAIL}`}>
          <Button size="lg">{CONTACT_EMAIL}</Button>
        </a>

        <p className="mt-6 text-xs text-ink-500">{t('responseTime')}</p>

        <div className="mt-8 border-t border-[rgb(var(--color-border))] pt-6">
          <p className="mb-4 text-sm text-ink-600">{t('form.intro')}</p>
          <ContactForm locale={params.locale} />
        </div>

        <HomeLink
          locale={params.locale}
          className="focus-ring mt-8 inline-block text-sm text-lagoon-600 hover:text-lagoon-500"
        >
          ← {brand('name')}
        </HomeLink>
      </Card>
    </main>
  );
}
