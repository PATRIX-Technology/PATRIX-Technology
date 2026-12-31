'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import { AED_PER_USD } from '@/lib/domain/partner-commission';
import { isStripeLiveMode } from '@/lib/billing/stripe';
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
    .select(
      'sadaqah_accrual_minor, sadaqah_currency, zakah_percent, zakah_haul_date, min_payout_usd_cents, min_payout_aed_minor',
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

export async function listOwnerExpensesAction(): Promise<
  { expenses: OwnerExpenseRow[] } | { error: string }
> {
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
  if (!Number.isFinite(input.amountMinor) || input.amountMinor <= 0)
    return { error: 'Enter a valid amount.' };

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
  /** Revenue - partner commission - costs, before the Corporate Tax
   * provision below -- shown so the provision line is never opaque. */
  operatingProfitAedMinor: number;
  operatingProfitUsdMinor: number;
  /** See corporate_tax_settings (0082) / computeCorporateTaxProvisionAedMinor
   * below -- 0 whenever corporateTaxEnabled is false. */
  corporateTaxProvisionAedMinor: number;
  corporateTaxProvisionUsdMinor: number;
  corporateTaxEnabled: boolean;
  /** Operating profit minus the Corporate Tax provision, everything
   * combined into one number via the fixed AED/USD peg (see
   * AED_PER_USD) -- shown in both currencies since there's no single
   * "right" one to report in. This is the headline figure, so it's
   * always post-provision -- never overstated by omitting tax. */
  netProfitAedMinor: number;
  netProfitUsdMinor: number;
}

export interface CorporateTaxSettings {
  enabled: boolean;
  /** 9 for 9%, not 0.09 -- easier to bind directly to a percentage input. */
  ratePercent: number;
  annualThresholdAedMinor: number;
  updatedAt: string;
}

const CORPORATE_TAX_SETTINGS_ID = '00000000-0000-0000-0000-000000000001';
const CORPORATE_TAX_SETTINGS_COLUMNS = 'enabled, rate, annual_threshold_aed_minor, updated_at';

type CorporateTaxSettingsRow = {
  enabled: boolean;
  rate: number | string;
  annual_threshold_aed_minor: number;
};

/** UAE Corporate Tax: 0% on taxable income up to the annual threshold
 * (AED 375,000 by default), `rate` (9% by default) above it. Pro-rates
 * the annual threshold to a monthly share (annual/12) since every P&L
 * here is monthly -- a simplification, not a real cumulative-annual
 * calculation. True liability depends on actual annual taxable profit
 * and belongs with the accountant at year-end; this is an estimate to
 * keep "Net Profit" from silently overstating what's actually left
 * once tax is due, not a tax filing. */
function computeCorporateTaxProvisionAedMinor(
  operatingProfitAedMinor: number,
  settings: CorporateTaxSettingsRow,
): number {
  if (!settings.enabled) return 0;
  const monthlyThreshold = settings.annual_threshold_aed_minor / 12;
  const taxableAedMinor = Math.max(0, operatingProfitAedMinor - monthlyThreshold);
  return Math.round(taxableAedMinor * Number(settings.rate));
}

export async function getCorporateTaxSettingsAction(): Promise<
  { settings: CorporateTaxSettings } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('corporate_tax_settings')
    .select(CORPORATE_TAX_SETTINGS_COLUMNS)
    .maybeSingle();
  if (error) return { error: errorMessage(error) };
  if (!data) return { error: 'No Corporate Tax settings row found.' };
  return {
    settings: {
      enabled: data.enabled,
      ratePercent: Number(data.rate) * 100,
      annualThresholdAedMinor: data.annual_threshold_aed_minor,
      updatedAt: data.updated_at,
    },
  };
}

export async function updateCorporateTaxSettingsAction(input: {
  enabled: boolean;
  ratePercent: number;
  annualThresholdAedMinor: number;
}): Promise<ActionResult> {
  if (!Number.isFinite(input.ratePercent) || input.ratePercent < 0 || input.ratePercent > 100) {
    return { error: 'Enter a valid tax rate percentage (0-100).' };
  }
  if (!Number.isFinite(input.annualThresholdAedMinor) || input.annualThresholdAedMinor < 0) {
    return { error: 'Enter a valid annual threshold.' };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('corporate_tax_settings')
    .update({
      enabled: input.enabled,
      rate: input.ratePercent / 100,
      annual_threshold_aed_minor: Math.round(input.annualThresholdAedMinor),
      updated_at: new Date().toISOString(),
    })
    .eq('id', CORPORATE_TAX_SETTINGS_ID);
  if (error) return { error: errorMessage(error) };
  return { message: 'Corporate Tax settings updated.' };
}

/** Converts a currency-keyed minor-unit map into one combined total,
 * via the fixed AED/USD peg. A currency that's neither AED nor USD has
 * no peg to convert through and is left out rather than guessed at. */
function combineIntoCurrency(
  amountsByCurrency: Record<string, number>,
  target: 'AED' | 'USD',
): number {
  let total = 0;
  for (const [currency, minor] of Object.entries(amountsByCurrency)) {
    if (currency === target) total += minor;
    else if (currency === 'AED' && target === 'USD') total += minor / AED_PER_USD;
    else if (currency === 'USD' && target === 'AED') total += minor * AED_PER_USD;
  }
  return Math.round(total);
}

export async function getMonthlyPnlAction(): Promise<
  { summary: MonthlyPnlSummary } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const monthStartStr = monthStart.toISOString().slice(0, 10);
  const nextMonthStartStr = nextMonthStart.toISOString().slice(0, 10);

  const [
    { data: orders, error: ordersError },
    { data: expenses, error: expensesError },
    { data: taxSettings, error: taxSettingsError },
  ] = await Promise.all([
    supabase
      .from('platform_order_ledger')
      .select('net_paid_amount_minor, currency, partner_id, commission_amount_minor')
      .eq('livemode', isStripeLiveMode())
      .gte('created_at', monthStart.toISOString()),
    supabase
      .from('owner_expenses')
      .select('amount_minor, currency')
      .gte('expense_month', monthStartStr)
      .lt('expense_month', nextMonthStartStr),
    supabase.from('corporate_tax_settings').select(CORPORATE_TAX_SETTINGS_COLUMNS).maybeSingle(),
  ]);
  if (ordersError) return { error: errorMessage(ordersError) };
  if (expensesError) return { error: errorMessage(expensesError) };
  if (taxSettingsError) return { error: errorMessage(taxSettingsError) };

  const revenueByCurrency: Record<string, number> = {};
  const partnerCommissionByCurrency: Record<string, number> = {};
  let partnerReferredOrders = 0;
  for (const o of orders ?? []) {
    revenueByCurrency[o.currency] = (revenueByCurrency[o.currency] ?? 0) + o.net_paid_amount_minor;
    if (o.partner_id && o.commission_amount_minor != null) {
      partnerCommissionByCurrency[o.currency] =
        (partnerCommissionByCurrency[o.currency] ?? 0) + o.commission_amount_minor;
      partnerReferredOrders += 1;
    }
  }

  const costsByCurrency: Record<string, number> = {};
  for (const e of expenses ?? []) {
    costsByCurrency[e.currency] = (costsByCurrency[e.currency] ?? 0) + e.amount_minor;
  }

  const operatingProfitAedMinor =
    combineIntoCurrency(revenueByCurrency, 'AED') -
    combineIntoCurrency(partnerCommissionByCurrency, 'AED') -
    combineIntoCurrency(costsByCurrency, 'AED');
  const operatingProfitUsdMinor =
    combineIntoCurrency(revenueByCurrency, 'USD') -
    combineIntoCurrency(partnerCommissionByCurrency, 'USD') -
    combineIntoCurrency(costsByCurrency, 'USD');

  const effectiveTaxSettings: CorporateTaxSettingsRow = taxSettings ?? {
    enabled: false,
    rate: 0.09,
    annual_threshold_aed_minor: 37500000,
  };
  const corporateTaxProvisionAedMinor = computeCorporateTaxProvisionAedMinor(
    operatingProfitAedMinor,
    effectiveTaxSettings,
  );
  const corporateTaxProvisionUsdMinor = Math.round(corporateTaxProvisionAedMinor / AED_PER_USD);

  return {
    summary: {
      monthStart: monthStartStr,
      revenueByCurrency,
      partnerCommissionByCurrency,
      costsByCurrency,
      totalOrders: (orders ?? []).length,
      partnerReferredOrders,
      operatingProfitAedMinor,
      operatingProfitUsdMinor,
      corporateTaxProvisionAedMinor,
      corporateTaxProvisionUsdMinor,
      corporateTaxEnabled: effectiveTaxSettings.enabled,
      netProfitAedMinor: operatingProfitAedMinor - corporateTaxProvisionAedMinor,
      netProfitUsdMinor: operatingProfitUsdMinor - corporateTaxProvisionUsdMinor,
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
 * Filtered to the deployment's own current livemode, same as
 * getMonthlyPnlAction/getMonthlyPnlReportAction above -- a test-mode
 * order (today, every order) must never show up as real income here or
 * in this list's CSV export once Stripe goes Live.
 */
export async function listAllOrdersAction(): Promise<
  { orders: AllOrderRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('platform_order_ledger')
    .select(
      'id, order_type, net_paid_amount_minor, currency, commission_amount_minor, created_at, tenants(name), partners(username)',
    )
    .eq('livemode', isStripeLiveMode())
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

export async function listSadaqahLedgerAction(): Promise<
  { entries: SadaqahLedgerRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('sadaqah_ledger')
    .select(
      'id, source_type, amount_minor, currency, status, recipient, reference, disbursed_at, created_at',
    )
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

export interface MonthlyExpenseTemplateRow {
  id: string;
  category: string;
  default_amount_minor: number;
  currency: string;
  is_variable: boolean;
  /** True when this amount is a founder-entered estimate rather than a
   * firm, invoiced number (migration 0119) -- surfaced as a visible
   * badge in the owner portal rather than left to freeform note text. */
  is_estimate: boolean;
  active: boolean;
  note: string | null;
}

export async function listMonthlyExpenseTemplatesAction(): Promise<
  { templates: MonthlyExpenseTemplateRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('monthly_expense_templates')
    .select('id, category, default_amount_minor, currency, is_variable, is_estimate, active, note')
    .order('category');
  if (error) return { error: errorMessage(error) };
  return { templates: (data ?? []) as MonthlyExpenseTemplateRow[] };
}

export async function updateMonthlyExpenseTemplateAction(
  id: string,
  input: Partial<
    Pick<MonthlyExpenseTemplateRow, 'default_amount_minor' | 'currency' | 'is_variable' | 'is_estimate' | 'active'>
  >,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('monthly_expense_templates').update(input).eq('id', id);
  if (error) return { error: errorMessage(error) };
  return {};
}

export interface BreakEvenEstimate {
  totalFixedCostsAedMinor: number;
  familyPlanName: string;
  familyPriceAedMinor: number;
  familyStoriesPerMonth: number;
  familyAiCostAedMinor: number;
  familyMarginAedMinor: number;
  familiesNeeded: number;
  nurseryPlanName: string;
  nurseryPriceAedMinor: number;
  nurseryStoriesPerMonth: number;
  nurseryAiCostAedMinor: number;
  nurseryMarginAedMinor: number;
  nurseriesNeeded: number;
}

/** $1.50 per story generated, Gemini's real per-story API cost -- a
 * variable, per-customer cost, distinct from the FIXED "Infra & AI"
 * overhead line in monthly_expense_templates (hosting/platform fees),
 * which is already counted once in totalFixedCostsAedMinor below and
 * must never be subtracted again here. */
const AI_COST_USD_PER_STORY = 1.5;

/**
 * How many paying families, or how many paying nurseries, alone would
 * cover this month's actual recorded fixed costs (owner_expenses, same
 * rows getMonthlyPnlAction sums) -- two separate single-type scenarios,
 * not a mixed one, since the founder asked "per family and per
 * nursery" rather than a blended target. Uses the cheapest active plan
 * per tenant type (Family / Starter) as a representative, conservative
 * price point -- a real mix of plans would break even sooner than this
 * estimate. Each plan's margin nets out two labeled assumptions: Stripe's
 * fee (2.9% + AED 1.00/charge, Stripe's standard UAE card rate -- not
 * pulled from stripe_fee_sync_entries, no real-volume data to average
 * yet) and the real per-story Gemini AI cost (AI_COST_USD_PER_STORY x
 * that plan's stories_per_month allowance, converted to AED at the same
 * peg used everywhere else in this codebase). Neither assumption is the
 * real, synced Stripe-fee cost line elsewhere in this file.
 */
export async function getBreakEvenEstimateAction(): Promise<
  { estimate: BreakEvenEstimate } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const monthStartStr = monthStart.toISOString().slice(0, 10);
  const nextMonthStartStr = nextMonthStart.toISOString().slice(0, 10);

  const [
    { data: expenses, error: expensesError },
    { data: familyPlan },
    { data: nurseryPlan },
  ] = await Promise.all([
    supabase
      .from('owner_expenses')
      .select('amount_minor, currency')
      .gte('expense_month', monthStartStr)
      .lt('expense_month', nextMonthStartStr),
    supabase
      .from('plans')
      .select('name, price_monthly_cents, stories_per_month')
      .eq('key', 'family_aed')
      .maybeSingle(),
    supabase
      .from('plans')
      .select('name, price_monthly_cents, stories_per_month')
      .eq('key', 'starter')
      .maybeSingle(),
  ]);
  if (expensesError) return { error: errorMessage(expensesError) };

  const costsByCurrency: Record<string, number> = {};
  for (const e of expenses ?? []) {
    costsByCurrency[e.currency] = (costsByCurrency[e.currency] ?? 0) + e.amount_minor;
  }
  const totalFixedCostsAedMinor = combineIntoCurrency(costsByCurrency, 'AED');

  const stripeFeeEstimateAedMinor = (priceMinor: number) => Math.round(priceMinor * 0.029) + 100;
  const aiCostAedMinor = (storiesPerMonth: number) =>
    Math.round(AI_COST_USD_PER_STORY * storiesPerMonth * AED_PER_USD * 100);
  const marginAedMinor = (priceMinor: number, storiesPerMonth: number) =>
    priceMinor - stripeFeeEstimateAedMinor(priceMinor) - aiCostAedMinor(storiesPerMonth);

  const familyPriceAedMinor = familyPlan?.price_monthly_cents ?? 4000;
  const familyStoriesPerMonth = familyPlan?.stories_per_month ?? 1;
  const nurseryPriceAedMinor = nurseryPlan?.price_monthly_cents ?? 74900;
  const nurseryStoriesPerMonth = nurseryPlan?.stories_per_month ?? 25;
  const familyAiCostAedMinor = aiCostAedMinor(familyStoriesPerMonth);
  const nurseryAiCostAedMinor = aiCostAedMinor(nurseryStoriesPerMonth);
  const familyMarginAedMinor = marginAedMinor(familyPriceAedMinor, familyStoriesPerMonth);
  const nurseryMarginAedMinor = marginAedMinor(nurseryPriceAedMinor, nurseryStoriesPerMonth);

  return {
    estimate: {
      totalFixedCostsAedMinor,
      familyPlanName: familyPlan?.name ?? 'Family',
      familyPriceAedMinor,
      familyStoriesPerMonth,
      familyAiCostAedMinor,
      familyMarginAedMinor,
      familiesNeeded: familyMarginAedMinor > 0 ? Math.ceil(totalFixedCostsAedMinor / familyMarginAedMinor) : 0,
      nurseryPlanName: nurseryPlan?.name ?? 'Starter',
      nurseryPriceAedMinor,
      nurseryStoriesPerMonth,
      nurseryAiCostAedMinor,
      nurseryMarginAedMinor,
      nurseriesNeeded: nurseryMarginAedMinor > 0 ? Math.ceil(totalFixedCostsAedMinor / nurseryMarginAedMinor) : 0,
    },
  };
}

/**
 * For a given month, ensures every active template has a matching
 * owner_expenses row (same category + expense_month) -- inserts the
 * template's default amount only when that category has no row yet
 * for this month; never touches or overwrites a row that's already
 * there, so an owner's edit for that month always wins over the
 * template from then on. Safe to call repeatedly.
 */
export async function applyMonthlyExpenseTemplatesAction(
  monthStartStr: string,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { data: templates, error: templatesError } = await supabase
    .from('monthly_expense_templates')
    .select('category, default_amount_minor, currency')
    .eq('active', true);
  if (templatesError) return { error: errorMessage(templatesError) };

  const { data: existing, error: existingError } = await supabase
    .from('owner_expenses')
    .select('category')
    .eq('expense_month', monthStartStr);
  if (existingError) return { error: errorMessage(existingError) };
  const existingCategories = new Set((existing ?? []).map((e) => e.category));

  const toInsert = (templates ?? [])
    .filter((t) => !existingCategories.has(t.category))
    .map((t) => ({
      category: t.category,
      amount_minor: t.default_amount_minor,
      currency: t.currency,
      expense_month: monthStartStr,
      note: 'Auto-applied from a recurring expense template.',
    }));
  if (toInsert.length === 0) return {};

  const { error: insertError } = await supabase.from('owner_expenses').insert(toInsert);
  if (insertError) return { error: errorMessage(insertError) };
  return {};
}

export interface MonthlyRevenueEntryRow {
  id: string;
  month: string;
  amount_minor: number;
  currency: string;
  source_label: string;
  note: string | null;
}

export async function listMonthlyRevenueEntriesAction(): Promise<
  { entries: MonthlyRevenueEntryRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('monthly_revenue_entries')
    .select('id, month, amount_minor, currency, source_label, note')
    .order('month', { ascending: false });
  if (error) return { error: errorMessage(error) };
  return { entries: (data ?? []) as MonthlyRevenueEntryRow[] };
}

export interface AddMonthlyRevenueEntryInput {
  month: string;
  amountMinor: number;
  currency: string;
  sourceLabel: string;
  note?: string;
}

export async function addMonthlyRevenueEntryAction(
  input: AddMonthlyRevenueEntryInput,
): Promise<ActionResult> {
  if (!input.sourceLabel.trim()) return { error: 'Enter a source for this revenue.' };
  if (!Number.isFinite(input.amountMinor) || input.amountMinor <= 0)
    return { error: 'Enter a valid amount.' };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('monthly_revenue_entries').insert({
    month: input.month,
    amount_minor: Math.round(input.amountMinor),
    currency: input.currency,
    source_label: input.sourceLabel.trim(),
    note: input.note?.trim() || null,
  });
  if (error) return { error: errorMessage(error) };
  return {};
}

export async function deleteMonthlyRevenueEntryAction(id: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('monthly_revenue_entries').delete().eq('id', id);
  if (error) return { error: errorMessage(error) };
  return {};
}

export interface MonthlyPnlReportRow {
  monthStart: string;
  revenueByCurrency: Record<string, number>;
  fixedCosts: { category: string; amount_minor: number; currency: string }[];
  variableCosts: { category: string; amount_minor: number; currency: string }[];
  otherCosts: { category: string; amount_minor: number; currency: string }[];
  partnerCommissionByCurrency: Record<string, number>;
  /** Summed from stripe_fee_sync_entries for this month (filtered to the
   * deployment's own current livemode) -- already folded into
   * totalVariableAedMinor/UsdMinor, shown separately so the P&L never
   * hides what came from the automated sync vs. the manual override
   * line. Empty until /api/cron/stripe-fee-sync has actually run and
   * found something for this month -- see docs/DECISIONS.md "Automated
   * Stripe fee sync". */
  stripeFeesSyncedByCurrency: Record<string, number>;
  sadaqahAccruedByCurrency: Record<string, number>;
  sadaqahDisbursedByCurrency: Record<string, number>;
  totalRevenueAedMinor: number;
  totalRevenueUsdMinor: number;
  totalFixedAedMinor: number;
  totalFixedUsdMinor: number;
  /** Variable template lines (ads, Stripe fees) + any uncategorized
   * owner_expenses row + partner commission, combined. */
  totalVariableAedMinor: number;
  totalVariableUsdMinor: number;
  operatingProfitAedMinor: number;
  operatingProfitUsdMinor: number;
  /** See corporate_tax_settings (0082) / computeCorporateTaxProvisionAedMinor
   * above -- 0 whenever corporateTaxEnabled is false. */
  corporateTaxProvisionAedMinor: number;
  corporateTaxProvisionUsdMinor: number;
  corporateTaxEnabled: boolean;
  sadaqahDisbursedAedMinor: number;
  sadaqahDisbursedUsdMinor: number;
  /** Operating profit minus the Corporate Tax provision minus Sadaqah
   * actually disbursed this month -- real cash that left, unlike the
   * Zakah estimate (never a ledger entry, never subtracted here -- see
   * getPlatformFinanceConfigAction). The true bottom line: never
   * overstated by omitting tax. */
  finalNetRetainedAedMinor: number;
  finalNetRetainedUsdMinor: number;
}

async function computeMonthlyPnlReport(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  monthStart: Date,
): Promise<MonthlyPnlReportRow> {
  const nextMonthStart = new Date(
    Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1),
  );
  const monthStartStr = monthStart.toISOString().slice(0, 10);
  const nextMonthStartStr = nextMonthStart.toISOString().slice(0, 10);

  const liveMode = isStripeLiveMode();

  const [
    { data: orders },
    { data: manualRevenue },
    { data: expenses },
    { data: templates },
    { data: sadaqah },
    { data: taxSettings },
    { data: stripeFeeEntries },
  ] = await Promise.all([
    supabase
      .from('platform_order_ledger')
      .select('net_paid_amount_minor, currency, partner_id, commission_amount_minor')
      .eq('livemode', liveMode)
      .gte('created_at', monthStart.toISOString())
      .lt('created_at', nextMonthStart.toISOString()),
    supabase
      .from('monthly_revenue_entries')
      .select('amount_minor, currency')
      .eq('month', monthStartStr),
    supabase
      .from('owner_expenses')
      .select('category, amount_minor, currency')
      .gte('expense_month', monthStartStr)
      .lt('expense_month', nextMonthStartStr),
    supabase.from('monthly_expense_templates').select('category, is_variable'),
    supabase
      .from('sadaqah_ledger')
      .select('amount_minor, currency, status, created_at, disbursed_at')
      .eq('livemode', liveMode),
    supabase.from('corporate_tax_settings').select(CORPORATE_TAX_SETTINGS_COLUMNS).maybeSingle(),
    // stripe_fee_sync_entries.stripe_created_at is when Stripe itself
    // created the balance transaction, not when this app synced it --
    // the right clock to bucket by month, same as platform_order_ledger
    // above uses its own created_at rather than a sync timestamp.
    supabase
      .from('stripe_fee_sync_entries')
      .select('fee_minor, currency')
      .eq('livemode', liveMode)
      .gte('stripe_created_at', monthStart.toISOString())
      .lt('stripe_created_at', nextMonthStart.toISOString()),
  ]);

  const revenueByCurrency: Record<string, number> = {};
  const partnerCommissionByCurrency: Record<string, number> = {};
  for (const o of orders ?? []) {
    revenueByCurrency[o.currency] = (revenueByCurrency[o.currency] ?? 0) + o.net_paid_amount_minor;
    if (o.partner_id && o.commission_amount_minor != null) {
      partnerCommissionByCurrency[o.currency] =
        (partnerCommissionByCurrency[o.currency] ?? 0) + o.commission_amount_minor;
    }
  }
  for (const r of manualRevenue ?? []) {
    revenueByCurrency[r.currency] = (revenueByCurrency[r.currency] ?? 0) + r.amount_minor;
  }

  const variableCategorySet = new Set(
    (templates ?? []).filter((t) => t.is_variable).map((t) => t.category),
  );
  const fixedCategorySet = new Set(
    (templates ?? []).filter((t) => !t.is_variable).map((t) => t.category),
  );

  const fixedCosts: { category: string; amount_minor: number; currency: string }[] = [];
  const variableCosts: { category: string; amount_minor: number; currency: string }[] = [];
  const otherCosts: { category: string; amount_minor: number; currency: string }[] = [];
  for (const e of expenses ?? []) {
    const row = { category: e.category, amount_minor: e.amount_minor, currency: e.currency };
    if (fixedCategorySet.has(e.category)) fixedCosts.push(row);
    else if (variableCategorySet.has(e.category)) variableCosts.push(row);
    else otherCosts.push(row);
  }

  const sadaqahAccruedByCurrency: Record<string, number> = {};
  const sadaqahDisbursedByCurrency: Record<string, number> = {};
  for (const s of sadaqah ?? []) {
    if (s.created_at >= monthStart.toISOString() && s.created_at < nextMonthStart.toISOString()) {
      sadaqahAccruedByCurrency[s.currency] =
        (sadaqahAccruedByCurrency[s.currency] ?? 0) + s.amount_minor;
    }
    if (
      s.status === 'disbursed' &&
      s.disbursed_at &&
      s.disbursed_at >= monthStart.toISOString() &&
      s.disbursed_at < nextMonthStart.toISOString()
    ) {
      sadaqahDisbursedByCurrency[s.currency] =
        (sadaqahDisbursedByCurrency[s.currency] ?? 0) + s.amount_minor;
    }
  }

  // Auto-synced Stripe fees (src/lib/billing/stripe-fee-sync.ts) are the
  // authoritative "Stripe fees" cost -- the manual "Stripe fees &
  // dispute buffer" owner_expenses line (already folded into
  // variableCosts/otherCosts above via variableCategorySet) is an
  // ADDITIVE top-up for anything the sync missed, not a parallel total,
  // so summing both here is correct, never a double-count of the same
  // fee -- see this migration's own note update and docs/DECISIONS.md
  // "Automated Stripe fee sync".
  const stripeFeesSyncedByCurrency: Record<string, number> = {};
  for (const f of stripeFeeEntries ?? []) {
    stripeFeesSyncedByCurrency[f.currency] = (stripeFeesSyncedByCurrency[f.currency] ?? 0) + f.fee_minor;
  }

  const fixedByCurrency: Record<string, number> = {};
  for (const f of fixedCosts)
    fixedByCurrency[f.currency] = (fixedByCurrency[f.currency] ?? 0) + f.amount_minor;
  const variableByCurrency: Record<string, number> = {};
  for (const v of [...variableCosts, ...otherCosts]) {
    variableByCurrency[v.currency] = (variableByCurrency[v.currency] ?? 0) + v.amount_minor;
  }
  for (const [currency, minor] of Object.entries(partnerCommissionByCurrency)) {
    variableByCurrency[currency] = (variableByCurrency[currency] ?? 0) + minor;
  }
  for (const [currency, minor] of Object.entries(stripeFeesSyncedByCurrency)) {
    variableByCurrency[currency] = (variableByCurrency[currency] ?? 0) + minor;
  }

  const totalRevenueAedMinor = combineIntoCurrency(revenueByCurrency, 'AED');
  const totalRevenueUsdMinor = combineIntoCurrency(revenueByCurrency, 'USD');
  const totalFixedAedMinor = combineIntoCurrency(fixedByCurrency, 'AED');
  const totalFixedUsdMinor = combineIntoCurrency(fixedByCurrency, 'USD');
  const totalVariableAedMinor = combineIntoCurrency(variableByCurrency, 'AED');
  const totalVariableUsdMinor = combineIntoCurrency(variableByCurrency, 'USD');
  const operatingProfitAedMinor = totalRevenueAedMinor - totalFixedAedMinor - totalVariableAedMinor;
  const operatingProfitUsdMinor = totalRevenueUsdMinor - totalFixedUsdMinor - totalVariableUsdMinor;
  const sadaqahDisbursedAedMinor = combineIntoCurrency(sadaqahDisbursedByCurrency, 'AED');
  const sadaqahDisbursedUsdMinor = combineIntoCurrency(sadaqahDisbursedByCurrency, 'USD');

  const effectiveTaxSettings: CorporateTaxSettingsRow = taxSettings ?? {
    enabled: false,
    rate: 0.09,
    annual_threshold_aed_minor: 37500000,
  };
  const corporateTaxProvisionAedMinor = computeCorporateTaxProvisionAedMinor(
    operatingProfitAedMinor,
    effectiveTaxSettings,
  );
  const corporateTaxProvisionUsdMinor = Math.round(corporateTaxProvisionAedMinor / AED_PER_USD);

  return {
    monthStart: monthStartStr,
    revenueByCurrency,
    fixedCosts,
    variableCosts,
    otherCosts,
    partnerCommissionByCurrency,
    stripeFeesSyncedByCurrency,
    sadaqahAccruedByCurrency,
    sadaqahDisbursedByCurrency,
    totalRevenueAedMinor,
    totalRevenueUsdMinor,
    totalFixedAedMinor,
    totalFixedUsdMinor,
    totalVariableAedMinor,
    totalVariableUsdMinor,
    operatingProfitAedMinor,
    operatingProfitUsdMinor,
    corporateTaxProvisionAedMinor,
    corporateTaxProvisionUsdMinor,
    corporateTaxEnabled: effectiveTaxSettings.enabled,
    sadaqahDisbursedAedMinor,
    sadaqahDisbursedUsdMinor,
    finalNetRetainedAedMinor:
      operatingProfitAedMinor - corporateTaxProvisionAedMinor - sadaqahDisbursedAedMinor,
    finalNetRetainedUsdMinor:
      operatingProfitUsdMinor - corporateTaxProvisionUsdMinor - sadaqahDisbursedUsdMinor,
  };
}

export async function getMonthlyPnlReportAction(
  monthStartStr: string,
): Promise<{ report: MonthlyPnlReportRow } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const monthStart = new Date(`${monthStartStr}T00:00:00.000Z`);
  if (Number.isNaN(monthStart.getTime())) return { error: 'Invalid month.' };
  const report = await computeMonthlyPnlReport(supabase, monthStart);
  return { report };
}

export interface QuarterlyPnlReportRow {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  months: MonthlyPnlReportRow[];
  totalRevenueAedMinor: number;
  totalRevenueUsdMinor: number;
  totalFixedAedMinor: number;
  totalFixedUsdMinor: number;
  totalVariableAedMinor: number;
  totalVariableUsdMinor: number;
  operatingProfitAedMinor: number;
  operatingProfitUsdMinor: number;
  corporateTaxProvisionAedMinor: number;
  corporateTaxProvisionUsdMinor: number;
  sadaqahDisbursedAedMinor: number;
  sadaqahDisbursedUsdMinor: number;
  finalNetRetainedAedMinor: number;
  finalNetRetainedUsdMinor: number;
}

export async function getQuarterlyPnlReportAction(
  year: number,
  quarter: 1 | 2 | 3 | 4,
): Promise<{ report: QuarterlyPnlReportRow } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const startMonthIndex = (quarter - 1) * 3;
  const months = await Promise.all(
    [0, 1, 2].map((i) =>
      computeMonthlyPnlReport(supabase, new Date(Date.UTC(year, startMonthIndex + i, 1))),
    ),
  );
  const sum = (key: keyof MonthlyPnlReportRow) =>
    months.reduce((total, m) => total + (m[key] as number), 0);

  return {
    report: {
      year,
      quarter,
      months,
      totalRevenueAedMinor: sum('totalRevenueAedMinor'),
      totalRevenueUsdMinor: sum('totalRevenueUsdMinor'),
      totalFixedAedMinor: sum('totalFixedAedMinor'),
      totalFixedUsdMinor: sum('totalFixedUsdMinor'),
      totalVariableAedMinor: sum('totalVariableAedMinor'),
      totalVariableUsdMinor: sum('totalVariableUsdMinor'),
      operatingProfitAedMinor: sum('operatingProfitAedMinor'),
      operatingProfitUsdMinor: sum('operatingProfitUsdMinor'),
      corporateTaxProvisionAedMinor: sum('corporateTaxProvisionAedMinor'),
      corporateTaxProvisionUsdMinor: sum('corporateTaxProvisionUsdMinor'),
      sadaqahDisbursedAedMinor: sum('sadaqahDisbursedAedMinor'),
      sadaqahDisbursedUsdMinor: sum('sadaqahDisbursedUsdMinor'),
      finalNetRetainedAedMinor: sum('finalNetRetainedAedMinor'),
      finalNetRetainedUsdMinor: sum('finalNetRetainedUsdMinor'),
    },
  };
}
