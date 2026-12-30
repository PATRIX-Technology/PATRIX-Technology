import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Flat discount applied at real Stripe checkout (and shown in both the
 * Billing page preview and the dashboard's plan-claim pricing card) for
 * any family account with a partner_code saved on their profile -- a
 * stand-in until the real Partner Portal lets each partner's own rate be
 * set individually. Applies on either billing interval; combines with
 * the Founding Member and post-cap standing discounts by taking whichever
 * is higher for that tenant, never stacking (see resolveDiscountPercent
 * in src/lib/domain/billing.ts, the single shared resolver).
 *
 * Founder-set customer-facing rate (confirmed 10%, distinct from the
 * partner's own 12% new / 6% renewal / 12% upgrade commission, which is
 * calculated on the POST-discount price the customer actually pays --
 * see record_partner_order() in supabase/migrations/0063_partner_portal.sql,
 * fed from the webhook's net_paid_amount_minor_in).
 */
export const PARTNER_CODE_DISCOUNT_PERCENT = 10;

/**
 * Applies an optional partner/influencer code to the caller's own
 * profile via set_partner_code() (see supabase/migrations/0060), which
 * normalizes (trim+uppercase) and is first-write-wins server-side -- so
 * this never overwrites a code already recorded, and never fails on an
 * empty or unrecognized code, just a silent no-op. Safe to call
 * speculatively from both the family sign-up flow and the dashboard's
 * post-login prompt. Returns false only on an actual DB error.
 */
export async function applyPartnerCodeIfPresent(supabase: SupabaseClient, code: string): Promise<boolean> {
  const trimmed = code.trim();
  if (!trimmed) return false;
  const { error } = await supabase.rpc('set_partner_code', { code: trimmed });
  return !error;
}
