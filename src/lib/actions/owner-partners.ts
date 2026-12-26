'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import { notifyPartnerOfApproval, notifyPartnerOfRejection } from '@/lib/notifications/email';
import type { ActionResult } from './auth';

/**
 * Every action below relies on RLS (owner-only select/write policies, or
 * the called RPC's own `if not is_platform_owner() then raise exception`
 * check -- see 0063/0064) for actual authorization, same convention as
 * the existing OwnerPartnerCodesSection/founding-member owner actions.
 * The /owner/partners PAGE is what gates and redirects an unauthorized
 * visitor away before any of these ever run.
 */

export interface PartnerApplicationRow {
  id: string;
  email: string;
  full_name: string;
  desired_username: string;
  pitch: string | null;
  payout_method: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  created_at: string;
}

export async function listPartnerApplicationsAction(): Promise<
  { applications: PartnerApplicationRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('partner_applications')
    .select('id, email, full_name, desired_username, pitch, payout_method, status, rejection_reason, created_at')
    .order('created_at', { ascending: false });
  if (error) return { error: errorMessage(error) };
  return { applications: (data ?? []) as PartnerApplicationRow[] };
}

export interface ApprovePartnerApplicationResult extends ActionResult {
  partnerId?: string;
}

export async function approvePartnerApplicationAction(
  applicationId: string,
  referralCode: string,
): Promise<ApprovePartnerApplicationResult> {
  const trimmed = referralCode.trim();
  if (!trimmed) return { error: 'Enter a referral code to issue.' };

  const supabase = await createSupabaseServerClient();
  const { data: app } = await supabase.from('partner_applications').select('email').eq('id', applicationId).maybeSingle();

  const { data, error } = await supabase.rpc('approve_partner_application', {
    application_id_in: applicationId,
    referral_code_in: trimmed,
  });
  if (error) return { error: errorMessage(error) };

  if (app?.email) await notifyPartnerOfApproval(app.email, trimmed.toUpperCase());

  return { partnerId: data as string };
}

export async function rejectPartnerApplicationAction(applicationId: string, reason?: string): Promise<ActionResult> {
  const trimmedReason = reason?.trim() || null;
  const supabase = await createSupabaseServerClient();
  const { data: app } = await supabase.from('partner_applications').select('email').eq('id', applicationId).maybeSingle();

  const { error } = await supabase.rpc('reject_partner_application', {
    application_id_in: applicationId,
    reason: trimmedReason,
  });
  if (error) return { error: errorMessage(error) };

  if (app?.email) await notifyPartnerOfRejection(app.email, trimmedReason);

  return {};
}

export interface PartnerRow {
  id: string;
  username: string;
  display_name: string;
  referral_code: string;
  payout_method: string;
  payout_details: Record<string, string | undefined>;
  status: 'active' | 'paused';
  approved_at: string;
}

/**
 * payout_details only ever holds non-secret routing hints the partner
 * typed into their own dashboard (an account holder name, a Wise/
 * Payoneer email, the LAST 4 digits of an IBAN -- never a full account
 * number or any credential; see partners.payout_details' column
 * comment in 0063_partner_portal.sql). Safe for the owner to read here
 * since it's exactly what's needed to coordinate the real transfer
 * manually outside the app -- full account numbers are exchanged
 * directly with the partner at payout time, never stored.
 */
export async function listPartnersAction(): Promise<{ partners: PartnerRow[] } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('partners')
    .select('id, username, display_name, referral_code, payout_method, payout_details, status, approved_at')
    .order('approved_at', { ascending: false });
  if (error) return { error: errorMessage(error) };
  return { partners: (data ?? []) as PartnerRow[] };
}

export async function setPartnerStatusAction(partnerId: string, status: 'active' | 'paused'): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('admin_set_partner_status', {
    target_partner_id: partnerId,
    new_status: status,
  });
  if (error) return { error: errorMessage(error) };
  return {};
}

export interface UnbatchedPartnerOrderSummaryRow {
  partner_id: string;
  /** Keyed by currency, e.g. { AED: { count: 3, commission_minor: 5730 }, USD: {...} } --
   * a payout batch combines every currency into one total (0070), so the
   * owner needs to see all of a partner's unbatched currencies together,
   * not one row per currency. */
  by_currency: Record<string, { count: number; commission_minor: number }>;
  oldest_unbatched_at: string;
}

interface PartnerOrderAdminRow {
  partner_id: string;
  currency: string;
  commission_amount_minor: number;
  payout_status: 'unbatched' | 'batched' | 'paid';
  created_at: string;
}

/**
 * One row per partner with at least one unbatched order, broken down by
 * currency -- what the owner sees to decide which payout batches are
 * worth creating. Via get_partner_orders_admin() (0066) rather than a
 * raw table select -- table-level select on partner_orders is revoked
 * from authenticated entirely, so even the owner reads through this
 * owner-gated RPC. No username join here (RPC results can't use
 * PostgREST's embed syntax); the caller resolves partner_id -> username
 * from its own already-loaded partners list.
 */
export async function listUnbatchedPartnerOrderSummaryAction(): Promise<
  { summary: UnbatchedPartnerOrderSummaryRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('get_partner_orders_admin');
  if (error) return { error: errorMessage(error) };

  const grouped = new Map<string, UnbatchedPartnerOrderSummaryRow>();
  for (const row of (data ?? []) as PartnerOrderAdminRow[]) {
    if (row.payout_status !== 'unbatched') continue;
    const existing = grouped.get(row.partner_id);
    if (existing) {
      const currencyEntry = existing.by_currency[row.currency] ?? { count: 0, commission_minor: 0 };
      currencyEntry.count += 1;
      currencyEntry.commission_minor += row.commission_amount_minor;
      existing.by_currency[row.currency] = currencyEntry;
      if (row.created_at < existing.oldest_unbatched_at) existing.oldest_unbatched_at = row.created_at;
    } else {
      grouped.set(row.partner_id, {
        partner_id: row.partner_id,
        by_currency: { [row.currency]: { count: 1, commission_minor: row.commission_amount_minor } },
        oldest_unbatched_at: row.created_at,
      });
    }
  }

  return { summary: [...grouped.values()].sort((a, b) => a.oldest_unbatched_at.localeCompare(b.oldest_unbatched_at)) };
}

export interface PartnerOrderAdminDetailRow {
  id: string;
  partner_id: string;
  tenant_id: string | null;
  tenant_name: string | null;
  order_type: 'subscription_new' | 'subscription_renewal' | 'single_story';
  net_paid_amount_minor: number;
  currency: string;
  commission_rate: number;
  commission_amount_minor: number;
  payout_status: 'unbatched' | 'batched' | 'paid';
  created_at: string;
}

/**
 * Every order referred through any partner's code, newest first -- the
 * owner-facing counterpart to getMyPartnerOrdersAction: via the same
 * get_partner_orders_admin() RPC (0066), but unlike the partner's own
 * view this one DOES resolve tenant_id -> tenant name, since the
 * privacy guarantee (never let a PARTNER learn which tenant they
 * referred) doesn't apply to the platform owner, who already has full
 * tenant access everywhere else in the app.
 */
export async function listAllPartnerOrdersAction(): Promise<
  { orders: PartnerOrderAdminDetailRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('get_partner_orders_admin');
  if (error) return { error: errorMessage(error) };

  const rows = (data ?? []) as Array<{
    id: string;
    partner_id: string;
    tenant_id: string | null;
    order_type: PartnerOrderAdminDetailRow['order_type'];
    net_paid_amount_minor: number;
    currency: string;
    commission_rate: number;
    commission_amount_minor: number;
    payout_status: PartnerOrderAdminDetailRow['payout_status'];
    created_at: string;
  }>;

  const tenantIds = [...new Set(rows.map((r) => r.tenant_id).filter((id): id is string => !!id))];
  const tenantNames = new Map<string, string>();
  if (tenantIds.length > 0) {
    const { data: tenants } = await supabase.from('tenants').select('id, name').in('id', tenantIds);
    for (const t of tenants ?? []) tenantNames.set(t.id, t.name);
  }

  const orders: PartnerOrderAdminDetailRow[] = rows
    .map((r) => ({
      id: r.id,
      partner_id: r.partner_id,
      tenant_id: r.tenant_id,
      tenant_name: r.tenant_id ? tenantNames.get(r.tenant_id) ?? null : null,
      order_type: r.order_type,
      net_paid_amount_minor: r.net_paid_amount_minor,
      currency: r.currency,
      commission_rate: r.commission_rate,
      commission_amount_minor: r.commission_amount_minor,
      payout_status: r.payout_status,
      created_at: r.created_at,
    }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return { orders };
}

export interface CreatePartnerPayoutBatchResult extends ActionResult {
  batchId?: string;
}

/**
 * Reads the owner-configurable minimum payout threshold live from
 * platform_finance_config (0064) and passes it into
 * create_partner_payout_batch() (0070) along with the owner's chosen
 * payout currency -- the RPC itself does the actual filtering (every
 * unbatched order from a fully completed calendar month, in ANY
 * currency), AED<->USD conversion at the fixed peg, summing, and
 * threshold check. This is just the parameter plumbing.
 */
export async function createPartnerPayoutBatchAction(
  partnerId: string,
  payoutCurrency: string,
): Promise<CreatePartnerPayoutBatchResult> {
  const supabase = await createSupabaseServerClient();
  const { data: config } = await supabase
    .from('platform_finance_config')
    .select('min_payout_usd_cents, min_payout_aed_minor')
    .eq('id', true)
    .maybeSingle();

  const minPayoutMinor =
    payoutCurrency.toUpperCase() === 'USD' ? config?.min_payout_usd_cents ?? 5000 : config?.min_payout_aed_minor ?? 18400;

  const { data, error } = await supabase.rpc('create_partner_payout_batch', {
    target_partner_id: partnerId,
    payout_currency: payoutCurrency.toUpperCase(),
    min_payout_minor: minPayoutMinor,
  });
  if (error) return { error: errorMessage(error) };
  return { batchId: data as string };
}

export async function confirmPartnerPayoutBatchAction(
  batchId: string,
  transferReference: string,
  transferFeeMinor: number,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('confirm_partner_payout_batch', {
    target_batch_id: batchId,
    transfer_reference_in: transferReference.trim(),
    transfer_fee_minor_in: Math.round(transferFeeMinor) || 0,
  });
  if (error) return { error: errorMessage(error) };
  return {};
}

export interface AllPartnerPayoutBatchRow {
  id: string;
  partner_id: string;
  partner_username: string;
  currency: string;
  period_start: string;
  period_end: string;
  total_commission_minor: number;
  /** Original per-currency amounts before conversion into `currency`,
   * e.g. { AED: 2682, USD: 480 } -- see 0070. */
  source_breakdown_minor: Record<string, number>;
  status: 'pending' | 'sent' | 'confirmed';
  transfer_reference: string | null;
  paid_at: string | null;
}

export async function listAllPartnerPayoutBatchesAction(): Promise<
  { batches: AllPartnerPayoutBatchRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('partner_payout_batches')
    .select(
      'id, partner_id, currency, period_start, period_end, total_commission_minor, source_breakdown_minor, status, transfer_reference, paid_at, partners(username)',
    )
    .order('created_at', { ascending: false });
  if (error) return { error: errorMessage(error) };

  return {
    batches: (data ?? []).map((row) => ({
      id: row.id,
      partner_id: row.partner_id,
      partner_username: (row.partners as unknown as { username: string } | null)?.username ?? '—',
      currency: row.currency,
      period_start: row.period_start,
      period_end: row.period_end,
      total_commission_minor: row.total_commission_minor,
      source_breakdown_minor: (row.source_breakdown_minor as Record<string, number> | null) ?? {},
      status: row.status,
      transfer_reference: row.transfer_reference,
      paid_at: row.paid_at,
    })),
  };
}
