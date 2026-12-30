import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Regression coverage for the staging-indexing-protection fail-safe added
 * alongside migration 0107's staging/production split: staging.ownlystories.com
 * shares Production's Supabase database, Gemini budget and Resend key, so
 * it must never be crawlable. src/app/robots.ts keys this off an exact
 * match against the real production URL (no fallback), so anything else
 * -- including an unset env var -- falls through to a blanket disallow.
 */
describe('robots()', () => {
  const originalUrl = process.env.NEXT_PUBLIC_APP_URL;

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = originalUrl;
  });

  async function freshRobots() {
    vi.resetModules();
    return (await import('@/app/robots')).default;
  }

  it('serves the real crawl rules on the exact production URL', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://ownlystories.com';
    const robots = await freshRobots();
    const result = robots();
    expect(Array.isArray(result.rules)).toBe(true);
    expect(result.sitemap).toBe('https://ownlystories.com/sitemap.xml');
  });

  it('disallows everything on the staging URL', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://staging.ownlystories.com';
    const robots = await freshRobots();
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });

  it('disallows everything when the env var is unset', async () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    const robots = await freshRobots();
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });

  it('disallows everything for a near-miss value (e.g. trailing slash)', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://ownlystories.com/';
    const robots = await freshRobots();
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });
});
