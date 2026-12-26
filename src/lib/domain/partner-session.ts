import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface PartnerContext {
  partnerId: string;
  username: string;
  displayName: string;
  referralCode: string;
  payoutMethod: 'wise' | 'payoneer' | 'wio_swift';
  payoutDetails: Record<string, unknown>;
  status: 'active' | 'paused';
}

/**
 * Loads the signed-in user's own `partners` row, if any -- the Partner
 * Portal equivalent of getCurrentTenantContext(), but against a
 * completely separate identity table (see 0063_partner_portal.sql: a
 * partner is not a tenant member, and the two concepts never overlap in
 * today's product). Returns null for a signed-out visitor or a signed-in
 * user who isn't a partner at all.
 */
export async function getCurrentPartnerContext(supabase: SupabaseClient): Promise<PartnerContext | null> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;

  const { data: partner } = await supabase
    .from('partners')
    .select('id, username, display_name, referral_code, payout_method, payout_details, status')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (!partner) return null;

  return {
    partnerId: partner.id,
    username: partner.username,
    displayName: partner.display_name,
    referralCode: partner.referral_code,
    payoutMethod: partner.payout_method,
    payoutDetails: (partner.payout_details ?? {}) as Record<string, unknown>,
    status: partner.status,
  };
}

export interface PartnerApplicationStatus {
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  createdAt: string;
}

/**
 * The signed-in user's own most recent application, via the
 * SECURITY DEFINER get_my_partner_application_status() RPC (0065) --
 * never a raw partner_applications select, which only the platform
 * owner may do (an application carries an email before any account link
 * is verified).
 */
interface GetMyPartnerApplicationStatusRow {
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  created_at: string;
}

export async function getMyPartnerApplicationStatus(
  supabase: SupabaseClient,
): Promise<PartnerApplicationStatus | null> {
  // Cast needed until supabase/types are regenerated against migration
  // 0065 -- get_my_partner_application_status() isn't in the generated
  // Database type yet, so .rpc() can't infer its return row on its own
  // (same pattern as getFoundingMemberStatusAction).
  const { data } = await supabase
    .rpc('get_my_partner_application_status')
    .maybeSingle<GetMyPartnerApplicationStatusRow>();
  if (!data) return null;
  return {
    status: data.status,
    rejectionReason: data.rejection_reason,
    createdAt: data.created_at,
  };
}
