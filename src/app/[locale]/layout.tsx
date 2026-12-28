import type { Metadata, Viewport } from 'next';
import { Fraunces, Manrope, IBM_Plex_Sans_Arabic } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { isLocale, localeDirection, locales } from '@/i18n/config';
import { notFound } from 'next/navigation';
import '../../styles/globals.css';
import { ToastProvider } from '@/components/ui/Toast';

const display = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const body = Manrope({
  subsets: ['latin'],
  variable: '--font-body',
  display: 'swap',
});

const arabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  // Not a variable font (unlike the Noto Kufi Arabic it replaces) — an
  // explicit weight list is required by next/font/google. These four
  // cover every weight class already used across the app (regular body
  // text, font-medium/font-semibold labels, font-bold emphasis) without
  // pulling in the full 100-900 range.
  weight: ['400', '500', '600', '700'],
  variable: '--font-arabic',
  display: 'swap',
});

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

const titleByLocale: Record<string, string> = {
  en: 'Ownly — Personalized Bilingual Storybooks for Kids',
  ar: 'Ownly — قصص أطفال مخصصة ثنائية اللغة',
};

const descriptionByLocale: Record<string, string> = {
  en: "Ownly creates personalised, illustrated storybooks that teach children values and habits — built for nurseries, schools, clinics and children's brands.",
  ar: 'تنشئ أونلي قصصًا مصورة مخصصة تُعلّم الأطفال القيم والعادات — مصممة للحضانات والمدارس والعيادات وعلامات الأطفال التجارية.',
};

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://ownlystories.com';

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  const title = titleByLocale[locale];
  const description = descriptionByLocale[locale];

  return {
    metadataBase: new URL(BASE_URL),
    title,
    description,
    manifest: '/manifest.webmanifest',
    alternates: {
      canonical: `/${locale}`,
      languages: {
        ...Object.fromEntries(locales.map((l) => [l, `/${l}`])),
        'x-default': '/en',
      },
    },
    openGraph: {
      title,
      description,
      type: 'website',
      url: `/${locale}`,
      siteName: 'Ownly',
      locale,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#2FBFA6',
  width: 'device-width',
  initialScale: 1,
};

export default async function LocaleLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const params = await props.params;

  const { children } = props;

  if (!isLocale(params.locale)) {
    notFound();
  }

  const messages = await getMessages();
  const dir = localeDirection[params.locale];

  return (
    <html
      lang={params.locale}
      dir={dir}
      className={`${display.variable} ${body.variable} ${arabic.variable}`}
    >
      <body className="min-h-screen antialiased">
        <a href="#main-content" className="skip-link focus-ring">
          Skip to main content
        </a>
        <NextIntlClientProvider messages={messages}>
          <ToastProvider>
            <div id="main-content">{children}</div>
          </ToastProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
