import type { Metadata } from 'next';
import { defaultLocale, locales, type Locale } from '@/i18n/config';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://ownlystories.com';

/**
 * Per-page title/description/canonical/hreflang/OG/Twitter metadata, shared
 * across every public route so none of them accidentally inherit the
 * homepage's (the bug this replaces -- every public page used to canonicalize
 * to `/${locale}` because only the root layout defined generateMetadata).
 */
export function buildPageMetadata({
  locale,
  path,
  title,
  description,
}: {
  locale: Locale;
  path: string;
  title: Record<Locale, string>;
  description: Record<Locale, string>;
}): Metadata {
  const resolvedTitle = title[locale];
  const resolvedDescription = description[locale];
  const url = `/${locale}${path}`;

  return {
    title: resolvedTitle,
    description: resolvedDescription,
    alternates: {
      canonical: url,
      languages: {
        ...Object.fromEntries(locales.map((l) => [l, `/${l}${path}`])),
        'x-default': `/${defaultLocale}${path}`,
      },
    },
    openGraph: {
      title: resolvedTitle,
      description: resolvedDescription,
      type: 'website',
      url,
      siteName: 'Ownly',
      locale,
    },
    twitter: {
      card: 'summary_large_image',
      title: resolvedTitle,
      description: resolvedDescription,
    },
  };
}
