'use server';

import { headers } from 'next/headers';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { enforceRateLimit, RateLimitExceededError } from '@/lib/rate-limit';
import type { ActionResult } from './auth';

/** Same best-effort caller IP pattern as founding-member.ts. */
async function requestIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || 'unknown';
}

// Same shape as the founding-member claim/waitlist limits -- generous for a
// real visitor, tight enough to stop a script hammering this public form.
const PLAN_INTEREST_RATE_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 };

export interface SubmitPlanInterestResult extends ActionResult {
  submitted?: boolean;
}

export interface PlanInterestInput {
  name: string;
  email: string;
  whatsapp?: string;
  planKey: string;
  billingInterval: 'monthly' | 'annual';
  currency: 'USD' | 'AED';
  locale: string;
}

/**
 * Records a signed-up family's exact plan + billing interval + currency
 * choice from the dashboard Billing tab's PlanPicker, since self-serve
 * Stripe checkout for Family/Family Plus isn't live yet (FEATURE_BILLING
 * flag off -- see src/app/api/billing/checkout/route.ts). No payment is
 * taken here; the founder follows up manually, same pattern as
 * joinFoundingMemberWaitlistAction. See migration 0056_plan_interest_leads.
 */
export async function submitPlanInterestAction(input: PlanInterestInput): Promise<SubmitPlanInterestResult> {
  try {
    await enforceRateLimit(
      `plan-interest:${await requestIp()}`,
      PLAN_INTEREST_RATE_LIMIT.limit,
      PLAN_INTEREST_RATE_LIMIT.windowMs,
    );
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { error: error.message };
    throw error;
  }

  const name = input.name.trim();
  const email = input.email.trim();
  if (!name || !email) return { error: 'Name and email are required.' };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('plan_interest_leads').insert({
    name,
    email,
    whatsapp_number: input.whatsapp?.trim() || null,
    plan_key: input.planKey,
    billing_interval: input.billingInterval,
    currency: input.currency,
    locale: input.locale,
  });
  if (error) return { error: error.message };

  return { submitted: true };
}
