import type { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://ownlystories.com';

// Fails safe: only the exact production URL gets the real rules below --
// staging.ownlystories.com, a Vercel preview *.vercel.app URL, or a
// missing/misconfigured env var all fall through to a blanket disallow,
// never the other way around. Staging must never be indexed while it
// shares Production's Supabase database, Gemini budget and Resend key.
// Deliberately no `?? 'https://ownlystories.com'` fallback here (unlike
// BASE_URL above, which is just a local-dev display convenience) --
// an unset NEXT_PUBLIC_APP_URL must read as "not production".
const IS_PRODUCTION_HOST = process.env.NEXT_PUBLIC_APP_URL === 'https://ownlystories.com';

// Named AI-crawler rules below apply the exact same allow/disallow as the
// `*` wildcard rule -- they're listed explicitly so it reads as a
// deliberate welcome for GEO/AI-answer visibility rather than an oversight.
const AI_CRAWLERS = ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'];

// Every page lives under a locale prefix (/en/..., /ar/...), so these need
// the wildcard to reach the private, authenticated areas -- a bare
// "/dashboard/" would never match "/en/dashboard/". /*/partner covers the
// authenticated Partner Portal sign-in gate and its /mfa-challenge,
// /mfa-enroll sub-pages; /partner/apply and /partner/terms are carved back
// out via the more specific allow rules (the longest matching rule wins).
const DISALLOW = ['/api/', '/*/dashboard', '/*/owner', '/*/staff', '/*/mfa', '/*/consent', '/*/partner'];
const ALLOW = ['/', '/*/partner/apply', '/*/partner/terms'];

export default function robots(): MetadataRoute.Robots {
  if (!IS_PRODUCTION_HOST) {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  return {
    rules: [
      { userAgent: '*', allow: ALLOW, disallow: DISALLOW },
      ...AI_CRAWLERS.map((userAgent) => ({ userAgent, allow: ALLOW, disallow: DISALLOW })),
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
