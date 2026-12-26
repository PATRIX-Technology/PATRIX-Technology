'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import type { ActionResult } from './auth';

/**
 * Relies on RLS (global_spend_cap_owner_only, migration 0005) for actual
 * authorization, same convention as go-live-checklist.ts -- the
 * /owner/finance PAGE is what gates and redirects an unauthorized visitor
 * away before any of these ever run.
 */

const GLOBAL_SPEND_CAP_ID = '00000000-0000-0000-0000-000000000001';
const SPEND_CAP_COLUMNS = 'monthly_cap_usd, current_period_spend_usd, period_start, kill_switch, updated_at';

export interface GlobalSpendCapRow {
  monthlyCapUsd: number;
  currentPeriodSpendUsd: number;
  periodStart: string;
  killSwitch: boolean;
  updatedAt: string;
}

function mapRow(row: {
  monthly_cap_usd: number | string;
  current_period_spend_usd: number | string;
  period_start: string;
  kill_switch: boolean;
  updated_at: string;
}): GlobalSpendCapRow {
  return {
    monthlyCapUsd: Number(row.monthly_cap_usd),
    currentPeriodSpendUsd: Number(row.current_period_spend_usd),
    periodStart: row.period_start,
    killSwitch: row.kill_switch,
    updatedAt: row.updated_at,
  };
}

export async function getGlobalSpendCapAction(): Promise<{ cap: GlobalSpendCapRow } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('global_spend_cap').select(SPEND_CAP_COLUMNS).maybeSingle();
  if (error) return { error: errorMessage(error) };
  if (!data) return { error: 'No spend cap row found.' };
  return { cap: mapRow(data) };
}

export async function updateGlobalSpendCapAction(newCapUsd: number): Promise<ActionResult> {
  if (!Number.isFinite(newCapUsd) || newCapUsd <= 0) {
    return { error: 'Enter a valid positive monthly cap.' };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('global_spend_cap')
    .update({ monthly_cap_usd: newCapUsd, updated_at: new Date().toISOString() })
    .eq('id', GLOBAL_SPEND_CAP_ID);
  if (error) return { error: errorMessage(error) };
  return { message: 'Monthly cap updated.' };
}

export async function resetGlobalSpendCapPeriodAction(): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('global_spend_cap')
    .update({
      current_period_spend_usd: 0,
      period_start: new Date().toISOString(),
      kill_switch: false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', GLOBAL_SPEND_CAP_ID);
  if (error) return { error: errorMessage(error) };
  return { message: 'Spend period reset.' };
}
