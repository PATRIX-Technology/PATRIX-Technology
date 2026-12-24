import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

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
