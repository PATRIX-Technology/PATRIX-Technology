'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { notifyOwnerOfPlanClaim } from '@/lib/notifications/email';
import type { OfferType } from './offer-countdown';
import type { ActionResult } from './auth';

export interface ClaimPlanResult extends ActionResult {
  claimed?: boolean;
}

export interface ClaimPlanInput {
  planKey: string;
  billingInterval: 'monthly' | 'annual';
  currency: 'USD' | 'AED';
  /** The live discount percent that applied at the moment of claiming,
   * for whichever billingInterval was chosen -- e.g. a founding member's
   * monthly rate (partner-referred only) or annual rate (open to all
   * founding members); see resolveDiscountPercent in
   * src/lib/domain/billing.ts. */
  discountPercent?: number;
  /** Set when a real, DB-persisted offer countdown (offer_countdowns,
   * migration 0115) was active for this tenant at claim time -- locks
   * that offer's discount in permanently via mark_offer_countdown_claimed,
   * regardless of how much later real Stripe checkout actually launches. */
  offerType?: OfferType;
}

/**
 * One-tap plan claim from the dashboard's PlanClaimCard -- no name/email
 * form, since tenant_id comes straight from the signed-in session (see
 * migration 0057_plan_claims). Family-only, same audience as the
 * Founding Member program itself.
 */
export async function claimPlanAction(input: ClaimPlanInput): Promise<ClaimPlanResult> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'You need to be signed in to claim a plan.' };
  if (context.tenantType !== 'family') {
    return { error: 'This offer is only available on family accounts.' };
  }

  const discountPercent = input.discountPercent ?? null;
  const { error } = await supabase.from('plan_claims').insert({
    tenant_id: context.tenantId,
    plan_key: input.planKey,
    billing_interval: input.billingInterval,
    currency: input.currency,
    discount_percent: discountPercent,
  });
  if (error) return { error: error.message };
  if (input.offerType) {
    await supabase.rpc('mark_offer_countdown_claimed', {
      target_tenant_id: context.tenantId,
      offer_type_in: input.offerType,
    });
  }
  await notifyOwnerOfPlanClaim({
    tenantName: context.tenantName,
    planKey: input.planKey,
    billingInterval: input.billingInterval,
    discountPercent,
  });

  return { claimed: true };
}
