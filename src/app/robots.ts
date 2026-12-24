import type { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://ownlystories.com';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Every page lives under a locale prefix (/en/..., /ar/...), so
        // these need the wildcard to reach the private, authenticated
        // areas -- a bare "/dashboard/" would never match "/en/dashboard/".
        disallow: ['/api/', '/*/dashboard', '/*/owner', '/*/staff', '/*/mfa', '/*/consent'],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
