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
const SPEND_CAP_COLUMNS =
  'monthly_cap_usd, current_period_spend_usd, period_start, kill_switch, updated_at';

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

export async function getGlobalSpendCapAction(): Promise<
  { cap: GlobalSpendCapRow } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('global_spend_cap')
    .select(SPEND_CAP_COLUMNS)
    .maybeSingle();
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

/** Static planning figure from docs/en/pricing.md "Cost basis" -- used only
 * as a fallback for the estimate below when gemini_usage_stats() has no
 * GENERATED pages yet to compute a real average from (pricedStoryCount /
 * pricedImageCount === 0), e.g. a brand-new environment. Never silently
 * swapped in once real data exists -- isEstimateFallback tells the UI which
 * case it's in so it can say so, rather than presenting a planning figure as
 * if it were observed spend. */
const PLANNING_COST_PER_STORY_USD = 1.5;
const PLANNING_COST_PER_IMAGE_USD = 0.101;

export interface GeminiPaidCreditsTopup {
  id: string;
  amountUsd: number;
  note: string | null;
  createdAt: string;
}

export interface GeminiPaidCreditsSummary {
  topups: GeminiPaidCreditsTopup[];
  totalToppedUpUsd: number;
  totalSpentAllTimeUsd: number;
  remainingUsd: number;
  avgCostPerStoryUsd: number;
  avgCostPerImageUsd: number;
  isEstimateFallback: boolean;
  estimatedStoriesRemaining: number;
  estimatedImagesRemaining: number;
}

export async function getGeminiPaidCreditsSummaryAction(): Promise<
  { summary: GeminiPaidCreditsSummary } | { error: string }
> {
  const supabase = await createSupabaseServerClient();

  const [topupsResult, statsResult] = await Promise.all([
    supabase
      .from('gemini_paid_credits_topups')
      .select('id, amount_usd, note, created_at')
      .order('created_at', { ascending: false }),
    supabase.rpc('gemini_usage_stats').maybeSingle(),
  ]);

  if (topupsResult.error) return { error: errorMessage(topupsResult.error) };
  if (statsResult.error) return { error: errorMessage(statsResult.error) };

  const topups: GeminiPaidCreditsTopup[] = (topupsResult.data ?? []).map((row) => ({
    id: row.id,
    amountUsd: Number(row.amount_usd),
    note: row.note,
    createdAt: row.created_at,
  }));
  const totalToppedUpUsd = topups.reduce((sum, row) => sum + row.amountUsd, 0);

  const stats = statsResult.data as {
    total_spent_all_time_usd: number | string | null;
    avg_cost_per_story_usd: number | string | null;
    priced_story_count: number | string | null;
    avg_cost_per_image_usd: number | string | null;
    priced_image_count: number | string | null;
  } | null;

  const totalSpentAllTimeUsd = Number(stats?.total_spent_all_time_usd ?? 0);
  const pricedStoryCount = Number(stats?.priced_story_count ?? 0);
  const pricedImageCount = Number(stats?.priced_image_count ?? 0);
  const isEstimateFallback = pricedStoryCount === 0 || pricedImageCount === 0;
  const avgCostPerStoryUsd = isEstimateFallback
    ? PLANNING_COST_PER_STORY_USD
    : Number(stats?.avg_cost_per_story_usd ?? PLANNING_COST_PER_STORY_USD);
  const avgCostPerImageUsd = isEstimateFallback
    ? PLANNING_COST_PER_IMAGE_USD
    : Number(stats?.avg_cost_per_image_usd ?? PLANNING_COST_PER_IMAGE_USD);

  const remainingUsd = totalToppedUpUsd - totalSpentAllTimeUsd;
  const estimatedStoriesRemaining = remainingUsd > 0 ? remainingUsd / avgCostPerStoryUsd : 0;
  const estimatedImagesRemaining = remainingUsd > 0 ? remainingUsd / avgCostPerImageUsd : 0;

  return {
    summary: {
      topups,
      totalToppedUpUsd,
      totalSpentAllTimeUsd,
      remainingUsd,
      avgCostPerStoryUsd,
      avgCostPerImageUsd,
      isEstimateFallback,
      estimatedStoriesRemaining,
      estimatedImagesRemaining,
    },
  };
}

export async function addGeminiPaidCreditsTopupAction(
  amountUsd: number,
  note: string,
): Promise<ActionResult> {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    return { error: 'Enter a valid positive top-up amount.' };
  }
  const supabase = await createSupabaseServerClient();
  const trimmedNote = note.trim();
  const { error } = await supabase
    .from('gemini_paid_credits_topups')
    .insert({ amount_usd: amountUsd, note: trimmedNote.length > 0 ? trimmedNote : null });
  if (error) return { error: errorMessage(error) };
  return { message: 'Top-up logged.' };
}

export interface RecentImageJobSummary {
  succeeded: number;
  failed: number;
  moderationBlocked: number;
  recentFailures: {
    id: string;
    createdAt: string;
    lastError: string | null;
    moderationBlocked: boolean;
  }[];
}

/** A FAILED GENERATE_PAGE_IMAGE job whose last_error starts this way was
 * rejected by the safety checker (RealImageProvider.ts), not a real
 * generation/infra failure -- see docs/DECISIONS.md "Gemini / AI spend-cap
 * investigation". Relies on story_jobs' own RLS (is_platform_owner() is
 * already one of its OR branches, migration 0001), same convention as the
 * spend-cap reads above -- no new policy needed. */
const MODERATION_ERROR_PREFIX = 'Image failed the safety check';

export async function getRecentImageJobSummaryAction(): Promise<
  { summary: RecentImageJobSummary } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('story_jobs')
    .select('id, status, last_error, created_at')
    .eq('job_type', 'GENERATE_PAGE_IMAGE')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) return { error: errorMessage(error) };

  let succeeded = 0;
  let failed = 0;
  let moderationBlocked = 0;
  const recentFailures: RecentImageJobSummary['recentFailures'] = [];
  for (const job of data ?? []) {
    if (job.status === 'SUCCEEDED') {
      succeeded += 1;
    } else if (job.status === 'FAILED') {
      const isModeration = (job.last_error ?? '').startsWith(MODERATION_ERROR_PREFIX);
      if (isModeration) moderationBlocked += 1;
      else failed += 1;
      if (recentFailures.length < 10) {
        recentFailures.push({
          id: job.id,
          createdAt: job.created_at,
          lastError: job.last_error,
          moderationBlocked: isModeration,
        });
      }
    }
  }
  return { summary: { succeeded, failed, moderationBlocked, recentFailures } };
}
