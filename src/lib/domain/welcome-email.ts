import type { TenantType } from '@/types/database';

/**
 * Pure decision logic behind sendWelcomeEmailIfDueAction (see
 * src/lib/actions/welcome-email.ts) -- whether a given dashboard load
 * should actually send the one-time new-family welcome email. Kept
 * separate from the Supabase I/O (auth.getUser, the atomic claim RPC,
 * sendEmail itself) so the full decision matrix is unit-testable
 * without a live database.
 *
 * `claimed` already covers both "already sent before" and "lost a
 * concurrent race to another request" identically -- claim_welcome_email_send
 * (migration 0118) returns false for both, by design, so neither case
 * can ever trigger a second send.
 */
export function shouldSendWelcomeEmail(input: {
  tenantType: TenantType | null;
  email: string | null;
  claimed: boolean;
}): boolean {
  if (input.tenantType !== 'family') return false;
  if (!input.email) return false;
  return input.claimed;
}

/** Only 'ar' renders Arabic copy -- every other locale (including an
 * unrecognised one) falls back to English. */
export function resolveWelcomeEmailLocale(locale: string): 'en' | 'ar' {
  return locale === 'ar' ? 'ar' : 'en';
}
