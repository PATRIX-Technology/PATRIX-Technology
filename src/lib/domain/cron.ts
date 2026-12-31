import { timingSafeEqual } from 'node:crypto';

/**
 * Checks the cron worker route's Authorization header against
 * CRON_SECRET using a constant-time comparison — a plain `!==` string
 * comparison leaks how many leading bytes matched via response timing,
 * which is exactly what a secret comparison must not do. `timingSafeEqual`
 * throws on a length mismatch rather than comparing, so that case is
 * checked (and rejected) explicitly first.
 */
export function isCronRequestAuthorized(authHeader: string | null, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authHeader ?? '');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/**
 * Identifies which scheduler called a cron route, from its own
 * User-Agent -- used only for a one-line log on each run during the 24h
 * window both the GitHub Actions workflows and the new vercel.json
 * `crons` entries call the same routes side by side (see
 * docs/DECISIONS.md). Vercel Cron always sends `vercel-cron/1.0`; the
 * GitHub Actions workflows here call curl with no `-A` override, so they
 * carry curl's own default `curl/<version>`. Anything else logs as
 * 'unknown' rather than guessing, since a wrong guess in a log line is
 * worse than an honest "don't know".
 */
export function identifyCronCaller(userAgent: string | null): 'vercel-cron' | 'github-actions' | 'unknown' {
  if (!userAgent) return 'unknown';
  if (userAgent.startsWith('vercel-cron/')) return 'vercel-cron';
  if (userAgent.startsWith('curl/')) return 'github-actions';
  return 'unknown';
}
