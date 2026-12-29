import type { MetadataRoute } from 'next';
import { defaultLocale, locales } from '@/i18n/config';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://ownlystories.com';

/**
 * Only the small set of pages meant to be publicly discoverable --
 * everything under /dashboard, /owner, /staff, /mfa and /consent is
 * private and authenticated (see robots.ts), so it has no business in a
 * sitemap either. /partner itself is the authenticated Partner Portal
 * sign-in gate (same treatment, see robots.ts) -- only its public
 * /apply and /terms sub-pages belong here.
 */
const PUBLIC_PATHS = [
  '',
  '/contact',
  '/legal',
  '/faq',
  '/partner/apply',
  '/partner/terms',
  '/family/sign-up',
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  return PUBLIC_PATHS.flatMap((path) =>
    locales.map((locale) => ({
      url: `${BASE_URL}/${locale}${path}`,
      lastModified: now,
      changeFrequency: path === '' ? ('weekly' as const) : ('monthly' as const),
      priority: path === '' ? 1 : 0.5,
      alternates: {
        languages: {
          ...Object.fromEntries(locales.map((l) => [l, `${BASE_URL}/${l}${path}`])),
          'x-default': `${BASE_URL}/${defaultLocale}${path}`,
        },
      },
    })),
  );
}
