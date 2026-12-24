import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Flat discount shown on the dashboard's plan-claim pricing card for any
 * family account with a partner_code saved on their profile -- a stand-in
 * until the real Partner Portal lets each partner's own rate be set
 * individually. Annual-only, same as every other discount PlanClaimCard
 * shows (see its own priceFor()); combines with the Founding Member
 * discount by taking whichever is higher for that tenant, never stacking
 * (see the dashboard page's planClaimDiscountPercent).
 *
 * Founder-set customer-facing rate (confirmed 10%, distinct from the
 * partner's own 12% new / 6% renewal / 12% upgrade commission, which is
 * calculated on the POST-discount price the customer actually pays --
 * that math has no code yet; it lands with the Partner Portal commission
 * engine and belongs in the Partner Agreement contract language too).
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
