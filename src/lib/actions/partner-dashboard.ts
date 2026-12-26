'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentPartnerContext } from '@/lib/domain/partner-session';
import { errorMessage } from '@/lib/errors';
import type { ActionResult } from './auth';

export interface PartnerOrderRow {
  id: string;
  order_type: 'subscription_new' | 'subscription_renewal' | 'single_story';
  net_paid_amount_minor: number;
  currency: string;
  commission_rate: number;
  commission_amount_minor: number;
  payout_status: 'unbatched' | 'batched' | 'paid';
  created_at: string;
}

/**
 * The signed-in partner's own orders/commission history, via the
 * get_my_partner_orders() SECURITY DEFINER RPC (0066) -- table-level
 * select on partner_orders is revoked from authenticated entirely, so a
 * partner can never read tenant_id/Stripe object ids by querying the
 * table directly, only through this column-limited RPC.
 */
export async function getMyPartnerOrdersAction(): Promise<{ orders: PartnerOrderRow[] } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const partner = await getCurrentPartnerContext(supabase);
  if (!partner) return { error: 'Not signed in as a partner.' };

  const { data, error } = await supabase.rpc('get_my_partner_orders');
  if (error) return { error: errorMessage(error) };

  return { orders: (data ?? []) as PartnerOrderRow[] };
}

export interface PartnerCustomerRow {
  customer_ref: string;
  first_order_type: 'subscription_new' | 'subscription_renewal' | 'single_story';
  order_count: number;
  lifetime_commission_minor: number;
  currency: string;
  subscription_status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'incomplete' | null;
  next_renewal_date: string | null;
  cancel_at_period_end: boolean | null;
  first_referred_at: string;
  latest_order_at: string;
}

/**
 * One row per distinct customer the partner referred (grouped by the
 * underlying tenant, which is never itself returned), via
 * get_my_partner_customers() (0068) -- includes each customer's next
 * subscription renewal date so the partner can track their book, without
 * ever learning which real family/nursery it is.
 */
export async function getMyPartnerCustomersAction(): Promise<
  { customers: PartnerCustomerRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const partner = await getCurrentPartnerContext(supabase);
  if (!partner) return { error: 'Not signed in as a partner.' };

  const { data, error } = await supabase.rpc('get_my_partner_customers');
  if (error) return { error: errorMessage(error) };

  return { customers: (data ?? []) as PartnerCustomerRow[] };
}

export interface PartnerPayoutBatchRow {
  id: string;
  currency: string;
  period_start: string;
  period_end: string;
  total_commission_minor: number;
  status: 'pending' | 'sent' | 'confirmed';
  paid_at: string | null;
  created_at: string;
}

export async function getMyPartnerPayoutBatchesAction(): Promise<
  { batches: PartnerPayoutBatchRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const partner = await getCurrentPartnerContext(supabase);
  if (!partner) return { error: 'Not signed in as a partner.' };

  const { data, error } = await supabase
    .from('partner_payout_batches')
    .select('id, currency, period_start, period_end, total_commission_minor, status, paid_at, created_at')
    .order('created_at', { ascending: false });
  if (error) return { error: errorMessage(error) };

  return { batches: (data ?? []) as PartnerPayoutBatchRow[] };
}

export interface UpdatePartnerPayoutDetailsInput {
  displayName?: string;
  payoutMethod?: 'wise' | 'payoneer' | 'wio_swift';
  payoutDetails?: Record<string, unknown>;
}

/**
 * A partner may update their own display name and payout routing info,
 * never their own status or referral_code -- enforced at the DB level
 * by a scoped column grant (0063_partner_portal.sql: only display_name,
 * payout_method, payout_details are grant(update)-ed to `authenticated`),
 * not just by what this action chooses to send.
 */
export async function updatePartnerPayoutDetailsAction(
  input: UpdatePartnerPayoutDetailsInput,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const partner = await getCurrentPartnerContext(supabase);
  if (!partner) return { error: 'Not signed in as a partner.' };

  const update: Record<string, unknown> = {};
  if (input.displayName !== undefined) update.display_name = input.displayName.trim();
  if (input.payoutMethod !== undefined) update.payout_method = input.payoutMethod;
  if (input.payoutDetails !== undefined) update.payout_details = input.payoutDetails;
  if (Object.keys(update).length === 0) return {};

  const { error } = await supabase.from('partners').update(update).eq('id', partner.partnerId);
  if (error) return { error: errorMessage(error) };

  return {};
}
