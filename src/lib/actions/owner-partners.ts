'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import { notifyPartnerOfApproval, notifyPartnerOfInvite, notifyPartnerOfRejection } from '@/lib/notifications/email';
import { isStripeLiveMode } from '@/lib/billing/stripe';
import { generatePartnerInviteToken, buildPartnerInviteUrl } from '@/lib/domain/partner-invites';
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
  /** Advisory only -- see desired_referral_code's column comment
   * (0090_partner_application_desired_code.sql). The owner's Approve
   * input is pre-filled with this but stays freely editable. */
  desired_referral_code: string | null;
  pitch: string | null;
  payout_method: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  created_at: string;
  /** True when an active (pending, not expired) invite link has already
   * been issued for this application -- see "Partner invite link without
   * requiring signup first" (0113). The owner shouldn't re-click Approve
   * while this is true; create_partner_invite blocks it anyway, but the
   * UI should make that obvious instead of surfacing a raw DB error. */
  invite_pending: boolean;
}

export async function listPartnerApplicationsAction(): Promise<
  { applications: PartnerApplicationRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, { data: invites }] = await Promise.all([
    supabase
      .from('partner_applications')
      .select(
        'id, email, full_name, desired_username, desired_referral_code, pitch, payout_method, status, rejection_reason, created_at',
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('partner_invites')
      .select('application_id')
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString()),
  ]);
  if (error) return { error: errorMessage(error) };

  const invitedApplicationIds = new Set((invites ?? []).map((i) => i.application_id));
  return {
    applications: ((data ?? []) as Omit<PartnerApplicationRow, 'invite_pending'>[]).map((app) => ({
      ...app,
      invite_pending: invitedApplicationIds.has(app.id),
    })),
  };
}

export interface ApprovePartnerApplicationResult extends ActionResult {
  partnerId?: string;
  /** Set when the applicant has no Ownly account yet -- an invite link
   * was issued (and emailed) instead of creating the partner instantly.
   * See "Partner invite link without requiring signup first" below. */
  invited?: boolean;
  inviteUrl?: string;
}

export async function approvePartnerApplicationAction(
  applicationId: string,
  referralCode: string,
): Promise<ApprovePartnerApplicationResult> {
  const trimmed = referralCode.trim();
  if (!trimmed) return { error: 'Enter a referral code to issue.' };

  const supabase = await createSupabaseServerClient();

  // partners.referral_code/username are both DB-unique (0063), so a
  // collision can never actually be created -- but without this check
  // the owner would only find out via a raw Postgres unique-violation
  // from approve_partner_application's insert. The code here is
  // whatever the owner just typed/edited in the Approve modal (not
  // necessarily desired_referral_code, which is only a pre-fill), so
  // it needs its own check even though submitPartnerApplicationAction
  // (0103) already checked the applicant's original desired values --
  // either could have been taken by someone else in the meantime, or
  // the owner could have changed the code to something already in use.
  const { data: codeAvailable, error: codeCheckError } = await supabase.rpc('partner_referral_code_available', {
    code_in: trimmed,
  });
  if (codeCheckError) return { error: errorMessage(codeCheckError) };
  if (!codeAvailable) {
    return { error: 'That referral code is already in use by another partner -- choose a different one.' };
  }

  const { data: app } = await supabase
    .from('partner_applications')
    .select('email, desired_username')
    .eq('id', applicationId)
    .maybeSingle();

  if (app?.desired_username) {
    const { data: usernameAvailable, error: usernameCheckError } = await supabase.rpc('partner_username_available', {
      username_in: app.desired_username,
    });
    if (usernameCheckError) return { error: errorMessage(usernameCheckError) };
    if (!usernameAvailable) {
      return {
        error: `The username "${app.desired_username}" is already taken by another partner -- this application can't be approved as-is.`,
      };
    }
  }

  // A partner applicant isn't required to have an Ownly account first --
  // applying only ever collected name/email, no sign-up. When one already
  // exists for this email (e.g. an existing family/nursery user applying
  // to also become a partner), approve instantly as before; otherwise
  // issue a shareable invite link instead of failing -- see
  // "Partner invite link without requiring signup first" (0113).
  const { data: accountExists, error: accountCheckError } = await supabase.rpc('partner_applicant_account_exists', {
    email_in: app?.email ?? '',
  });
  if (accountCheckError) return { error: errorMessage(accountCheckError) };

  if (!accountExists) {
    const { token, tokenHash } = generatePartnerInviteToken();
    const { error: inviteError } = await supabase.rpc('create_partner_invite', {
      application_id_in: applicationId,
      token_hash_in: tokenHash,
      referral_code_in: trimmed,
    });
    if (inviteError) return { error: errorMessage(inviteError) };

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
    const inviteUrl = buildPartnerInviteUrl(baseUrl, 'en', token);
    if (app?.email) await notifyPartnerOfInvite(app.email, inviteUrl);

    return { invited: true, inviteUrl };
  }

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
 * payout_details holds the routing info the partner typed into their own
 * dashboard -- an account holder name, a bank name, a SWIFT/BIC code, and
 * the FULL IBAN (see partners.payout_details' column comment in
 * 0083_partner_full_iban.sql) -- so the owner can send the real transfer
 * from here without a separate back-and-forth with the partner. Still no
 * card number or any third-party credential, and still gated the same
 * way: RLS on `partners` only lets the partner read/write their own row
 * and lets the platform owner read every row (0063_partner_portal.sql).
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

export interface NurseryTenantOption {
  id: string;
  name: string;
}

/**
 * Every nursery tenant, for the "Record a direct-contract order" picker
 * below -- only 2 nurseries exist today, so a plain dropdown (no search)
 * is enough; see docs/DECISIONS.md "Manual partner order for
 * direct-contract nurseries".
 */
export async function listNurseryTenantsAction(): Promise<
  { tenants: NurseryTenantOption[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('tenants')
    .select('id, name')
    .eq('tenant_type', 'nursery')
    .order('name', { ascending: true });
  if (error) return { error: errorMessage(error) };
  return { tenants: (data ?? []) as NurseryTenantOption[] };
}

/**
 * Manual commission entry for a direct-contract nursery that never went
 * through Stripe checkout -- e.g. a colleague brought in a nursery on a
 * paper/invoice deal, acting as the introducing partner. Credits the
 * same 12% (new/upgrade) or 6% (renewal) rate record_partner_order
 * (0063) uses for a real Stripe order, via the owner-only
 * record_manual_partner_order() RPC (0097), which computes the rate
 * itself rather than trusting the caller. Does not touch
 * /api/billing/checkout, the webhook, or print-order logic at all --
 * this only ever inserts a partner_orders row.
 */
export async function recordManualPartnerOrderAction(
  partnerId: string,
  tenantId: string,
  orderType: 'subscription_new' | 'subscription_renewal',
  grossAmountMinor: number,
  currency: string,
): Promise<ActionResult> {
  if (!Number.isInteger(grossAmountMinor) || grossAmountMinor <= 0) {
    return { error: 'Enter a valid positive amount.' };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('record_manual_partner_order', {
    partner_id_in: partnerId,
    tenant_id_in: tenantId,
    order_type_in: orderType,
    gross_amount_minor_in: grossAmountMinor,
    currency_in: currency,
    livemode_in: isStripeLiveMode(),
  });
  if (error) return { error: errorMessage(error) };
  return {};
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
    target_livemode: isStripeLiveMode(),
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
  /** Set only once confirmed (confirm_partner_payout_batch, 0063) --
   * the bank/transfer fee deducted from the PARTNER's payout, never
   * absorbed by Ownly. total_commission_minor - transfer_fee_minor =
   * what was actually transferred. */
  transfer_fee_minor: number | null;
  paid_at: string | null;
}

export async function listAllPartnerPayoutBatchesAction(): Promise<
  { batches: AllPartnerPayoutBatchRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('partner_payout_batches')
    .select(
      'id, partner_id, currency, period_start, period_end, total_commission_minor, source_breakdown_minor, status, transfer_reference, transfer_fee_minor, paid_at, partners(username)',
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
      transfer_fee_minor: row.transfer_fee_minor,
      paid_at: row.paid_at,
    })),
  };
}
