'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import { AED_PER_USD } from '@/lib/domain/partner-commission';
import type { ActionResult } from './auth';

/**
 * Owner-only finance tooling for the Phase 2 Sadaqah/Zakah requirement:
 * a real expenses ledger, the Sadaqah accrual/disbursement ledger, and
 * the Zakah estimate config. All reads/writes rely on RLS
 * (platform_finance_config/owner_expenses/sadaqah_ledger are all
 * owner-only, see 0064_owner_finance_sadaqah.sql) or a SECURITY DEFINER
 * RPC that re-checks is_platform_owner() itself (disburse_sadaqah) --
 * same convention as owner-partners.ts. The /owner/finance PAGE gates
 * and redirects an unauthorized visitor away before any of this runs.
 */

export interface PlatformFinanceConfig {
  sadaqah_accrual_minor: number;
  sadaqah_currency: string;
  zakah_percent: number;
  zakah_haul_date: string | null;
  min_payout_usd_cents: number;
  min_payout_aed_minor: number;
}

export async function getPlatformFinanceConfigAction(): Promise<
  { config: PlatformFinanceConfig } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('platform_finance_config')
    .select('sadaqah_accrual_minor, sadaqah_currency, zakah_percent, zakah_haul_date, min_payout_usd_cents, min_payout_aed_minor')
    .eq('id', true)
    .maybeSingle();
  if (error || !data) return { error: error ? errorMessage(error) : 'Finance config not found.' };
  return { config: data as PlatformFinanceConfig };
}

export async function updatePlatformFinanceConfigAction(
  input: Partial<PlatformFinanceConfig>,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('platform_finance_config').update(input).eq('id', true);
  if (error) return { error: errorMessage(error) };
  return {};
}

export interface OwnerExpenseRow {
  id: string;
  category: string;
  amount_minor: number;
  currency: string;
  expense_month: string;
  note: string | null;
  created_at: string;
}

export async function listOwnerExpensesAction(): Promise<{ expenses: OwnerExpenseRow[] } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('owner_expenses')
    .select('id, category, amount_minor, currency, expense_month, note, created_at')
    .order('expense_month', { ascending: false });
  if (error) return { error: errorMessage(error) };
  return { expenses: (data ?? []) as OwnerExpenseRow[] };
}

export interface AddOwnerExpenseInput {
  category: string;
  amountMinor: number;
  currency: string;
  expenseMonth: string;
  note?: string;
}

export async function addOwnerExpenseAction(input: AddOwnerExpenseInput): Promise<ActionResult> {
  if (!input.category.trim()) return { error: 'Enter a category.' };
  if (!Number.isFinite(input.amountMinor) || input.amountMinor <= 0) return { error: 'Enter a valid amount.' };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('owner_expenses').insert({
    category: input.category.trim(),
    amount_minor: Math.round(input.amountMinor),
    currency: input.currency,
    expense_month: input.expenseMonth,
    note: input.note?.trim() || null,
  });
  if (error) return { error: errorMessage(error) };
  return {};
}

export async function deleteOwnerExpenseAction(id: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('owner_expenses').delete().eq('id', id);
  if (error) return { error: errorMessage(error) };
  return {};
}

export interface MonthlyPnlSummary {
  monthStart: string;
  /** Every paid order this month, regardless of partner referral --
   * from platform_order_ledger (0071), written by the Stripe webhook
   * alongside the existing partner_orders/sadaqah writes. */
  revenueByCurrency: Record<string, number>;
  /** Commission accrued (earned, not necessarily paid out yet) on this
   * month's partner-referred orders -- a real cost against this
   * month's revenue, independent of when the payout batch actually
   * gets created or confirmed paid. */
  partnerCommissionByCurrency: Record<string, number>;
  /** From owner_expenses for this month -- Vercel/Supabase/Claude/etc,
   * whatever the owner has logged. */
  costsByCurrency: Record<string, number>;
  totalOrders: number;
  partnerReferredOrders: number;
  /** Revenue - partner commission - costs, everything combined into one
   * number via the fixed AED/USD peg (see AED_PER_USD) -- shown in both
   * currencies since there's no single "right" one to report in. */
  netProfitAedMinor: number;
  netProfitUsdMinor: number;
}

/** Converts a currency-keyed minor-unit map into one combined total,
 * via the fixed AED/USD peg. A currency that's neither AED nor USD has
 * no peg to convert through and is left out rather than guessed at. */
function combineIntoCurrency(amountsByCurrency: Record<string, number>, target: 'AED' | 'USD'): number {
  let total = 0;
  for (const [currency, minor] of Object.entries(amountsByCurrency)) {
    if (currency === target) total += minor;
    else if (currency === 'AED' && target === 'USD') total += minor / AED_PER_USD;
    else if (currency === 'USD' && target === 'AED') total += minor * AED_PER_USD;
  }
  return Math.round(total);
}

export async function getMonthlyPnlAction(): Promise<{ summary: MonthlyPnlSummary } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const monthStartStr = monthStart.toISOString().slice(0, 10);
  const nextMonthStartStr = nextMonthStart.toISOString().slice(0, 10);

  const [{ data: orders, error: ordersError }, { data: expenses, error: expensesError }] = await Promise.all([
    supabase
      .from('platform_order_ledger')
      .select('net_paid_amount_minor, currency, partner_id, commission_amount_minor')
      .gte('created_at', monthStart.toISOString()),
    supabase
      .from('owner_expenses')
      .select('amount_minor, currency')
      .gte('expense_month', monthStartStr)
      .lt('expense_month', nextMonthStartStr),
  ]);
  if (ordersError) return { error: errorMessage(ordersError) };
  if (expensesError) return { error: errorMessage(expensesError) };

  const revenueByCurrency: Record<string, number> = {};
  const partnerCommissionByCurrency: Record<string, number> = {};
  let partnerReferredOrders = 0;
  for (const o of orders ?? []) {
    revenueByCurrency[o.currency] = (revenueByCurrency[o.currency] ?? 0) + o.net_paid_amount_minor;
    if (o.partner_id && o.commission_amount_minor != null) {
      partnerCommissionByCurrency[o.currency] = (partnerCommissionByCurrency[o.currency] ?? 0) + o.commission_amount_minor;
      partnerReferredOrders += 1;
    }
  }

  const costsByCurrency: Record<string, number> = {};
  for (const e of expenses ?? []) {
    costsByCurrency[e.currency] = (costsByCurrency[e.currency] ?? 0) + e.amount_minor;
  }

  return {
    summary: {
      monthStart: monthStartStr,
      revenueByCurrency,
      partnerCommissionByCurrency,
      costsByCurrency,
      totalOrders: (orders ?? []).length,
      partnerReferredOrders,
      netProfitAedMinor:
        combineIntoCurrency(revenueByCurrency, 'AED') -
        combineIntoCurrency(partnerCommissionByCurrency, 'AED') -
        combineIntoCurrency(costsByCurrency, 'AED'),
      netProfitUsdMinor:
        combineIntoCurrency(revenueByCurrency, 'USD') -
        combineIntoCurrency(partnerCommissionByCurrency, 'USD') -
        combineIntoCurrency(costsByCurrency, 'USD'),
    },
  };
}

export interface AllOrderRow {
  id: string;
  tenant_name: string | null;
  order_type: 'subscription_new' | 'subscription_renewal' | 'single_story';
  net_paid_amount_minor: number;
  currency: string;
  partner_username: string | null;
  commission_amount_minor: number | null;
  created_at: string;
}

/**
 * Every paid order platform-wide, partner-referred or not -- for the
 * owner's own "what did Ownly actually earn" view, as distinct from
 * the partner-only orders list on /owner/partners. Reads
 * platform_order_ledger (0071), written by the Stripe webhook; starts
 * from whenever that migration landed plus a one-time backfill from
 * partner_orders' existing history, not from the beginning of time.
 */
export async function listAllOrdersAction(): Promise<{ orders: AllOrderRow[] } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('platform_order_ledger')
    .select('id, order_type, net_paid_amount_minor, currency, commission_amount_minor, created_at, tenants(name), partners(username)')
    .order('created_at', { ascending: false });
  if (error) return { error: errorMessage(error) };
  return {
    orders: (data ?? []).map((row) => ({
      id: row.id,
      tenant_name: (row.tenants as unknown as { name: string } | null)?.name ?? null,
      order_type: row.order_type,
      net_paid_amount_minor: row.net_paid_amount_minor,
      currency: row.currency,
      partner_username: (row.partners as unknown as { username: string } | null)?.username ?? null,
      commission_amount_minor: row.commission_amount_minor,
      created_at: row.created_at,
    })),
  };
}

export interface SadaqahLedgerRow {
  id: string;
  source_type: 'subscription_new' | 'subscription_renewal' | 'single_story';
  amount_minor: number;
  currency: string;
  status: 'accrued' | 'disbursed';
  recipient: string | null;
  reference: string | null;
  disbursed_at: string | null;
  created_at: string;
}

export async function listSadaqahLedgerAction(): Promise<{ entries: SadaqahLedgerRow[] } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('sadaqah_ledger')
    .select('id, source_type, amount_minor, currency, status, recipient, reference, disbursed_at, created_at')
    .order('created_at', { ascending: false });
  if (error) return { error: errorMessage(error) };
  return { entries: (data ?? []) as SadaqahLedgerRow[] };
}

export async function disburseSadaqahAction(
  ledgerIds: string[],
  recipient: string,
  reference: string,
): Promise<ActionResult & { disbursedCount?: number }> {
  if (ledgerIds.length === 0) return { error: 'Select at least one accrued entry.' };
  if (!recipient.trim()) return { error: 'Enter a recipient.' };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('disburse_sadaqah', {
    ledger_ids: ledgerIds,
    recipient_in: recipient.trim(),
    reference_in: reference.trim() || null,
  });
  if (error) return { error: errorMessage(error) };
  return { disbursedCount: data as number };
}
