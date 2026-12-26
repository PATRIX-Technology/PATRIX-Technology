'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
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
  payout_hold_period_days: number;
  min_payout_usd_cents: number;
  min_payout_aed_minor: number;
}

export async function getPlatformFinanceConfigAction(): Promise<
  { config: PlatformFinanceConfig } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('platform_finance_config')
    .select(
      'sadaqah_accrual_minor, sadaqah_currency, zakah_percent, zakah_haul_date, payout_hold_period_days, min_payout_usd_cents, min_payout_aed_minor',
    )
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
