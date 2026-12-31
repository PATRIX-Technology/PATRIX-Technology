import type Stripe from 'stripe';
import type { Plan, SubscriptionStatus, TenantType } from '@/types/database';

/**
 * Maps Stripe's subscription status strings onto our own enum. Kept as an
 * explicit allow-list (not a passthrough cast) so a new Stripe status we
 * haven't accounted for fails loudly instead of writing garbage into the
 * database.
 */
export function mapStripeSubscriptionStatus(stripeStatus: Stripe.Subscription.Status): SubscriptionStatus {
  switch (stripeStatus) {
    case 'trialing':
      return 'trialing';
    case 'active':
      return 'active';
    case 'past_due':
      return 'past_due';
    case 'canceled':
    case 'unpaid':
      return 'canceled';
    case 'incomplete':
    case 'incomplete_expired':
    case 'paused':
      return 'incomplete';
    default:
      // Stripe's type includes a forward-compatible `OtherString` catch-all
      // member, so this branch is reachable by the type system even though
      // every documented status is handled above — fail loudly rather than
      // silently mapping an unrecognised status to a guessed value.
      throw new Error(`Unhandled Stripe subscription status: ${String(stripeStatus)}`);
  }
}

export interface SubscriptionUpsert {
  tenant_id: string;
  plan_id?: string;
  stripe_customer_id: string;
  stripe_subscription_id: string;
  status: SubscriptionStatus;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
}

export interface StripeSubscriptionLike {
  id: string;
  customer: string | { id: string };
  status: Stripe.Subscription.Status;
  cancel_at_period_end: boolean;
  /** As of Stripe's newer API versions, billing period lives on each
   * subscription item rather than the subscription itself. We only ever
   * create single-item subscriptions (one plan per tenant), so the first
   * item's period is the subscription's period. */
  items: { data: Array<{ current_period_start: number; current_period_end: number }> };
}

/**
 * Pure mapping from a Stripe Subscription object (as delivered in
 * customer.subscription.created/updated/deleted webhooks) to the fields
 * we persist. No I/O — fully unit-testable with a hand-built fixture, and
 * exercised the same way whether the subscription came from a fresh
 * checkout or a later renewal/cancellation.
 */
export function subscriptionFromStripe(
  subscription: StripeSubscriptionLike,
  tenantId: string,
  planId?: string,
): SubscriptionUpsert {
  const customerId =
    typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;
  const firstItem = subscription.items.data[0];

  return {
    tenant_id: tenantId,
    ...(planId ? { plan_id: planId } : {}),
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    status: mapStripeSubscriptionStatus(subscription.status),
    current_period_start: firstItem ? new Date(firstItem.current_period_start * 1000).toISOString() : null,
    current_period_end: firstItem ? new Date(firstItem.current_period_end * 1000).toISOString() : null,
    cancel_at_period_end: subscription.cancel_at_period_end,
  };
}

/**
 * Extracts our own tenant_id / plan_id metadata from a Checkout Session —
 * we set these explicitly when creating the session (see
 * src/app/api/billing/checkout/route.ts) specifically so the webhook
 * handler never has to guess which tenant a Stripe object belongs to.
 */
export function extractCheckoutMetadata(
  session: Pick<Stripe.Checkout.Session, 'metadata'>,
): { tenantId: string; planId: string } {
  const tenantId = session.metadata?.tenant_id;
  const planId = session.metadata?.plan_id;
  if (!tenantId || !planId) {
    throw new Error('Checkout session is missing required tenant_id/plan_id metadata.');
  }
  return { tenantId, planId };
}

/**
 * A nursery-priced plan (Starter/Growth/Network) and a family-priced plan
 * (Family/Family Plus) share the same `plans` table, so nothing at the
 * schema level stops a nursery from checking out with a family plan or
 * vice versa — this is the actual enforcement, called from the checkout
 * route before a Stripe session is ever created.
 */
export function planIsAvailableForTenant(plan: Pick<Plan, 'audience'>, tenantType: TenantType): boolean {
  return plan.audience === tenantType;
}

/**
 * How much cheaper a plan's annual price is than paying its monthly price
 * for 12 months, as a rounded percentage — what the billing UI shows next
 * to the annual toggle (e.g. "Save 20% vs. monthly"). Every plan already
 * has both price_monthly_cents and price_annual_cents (see
 * scripts/seed-platform-data.mjs), so this is pure arithmetic, not a
 * lookup — no plan should ever have a $0 monthly price, but guards
 * against a division by zero rather than throwing on bad seed data.
 */
export function annualSavingsPercent(plan: Pick<Plan, 'price_monthly_cents' | 'price_annual_cents'>): number {
  const costIfPaidMonthly = plan.price_monthly_cents * 12;
  if (costIfPaidMonthly <= 0) return 0;
  return Math.round((1 - plan.price_annual_cents / costIfPaidMonthly) * 100);
}

export interface FoundingProgramRates {
  /** Rate for a tenant that claimed a spot, billing annually. */
  annualPercent: number;
  /** Rate for a tenant that claimed a spot, billing monthly. */
  monthlyPercent: number;
  /** Standing rate applied to every family checkout once the program
   * has closed (see get_founding_member_status().is_open), whether or
   * not that tenant ever claimed a spot. 0 disables it. */
  standardPercent: number;
  /** Whether the program still has spots left (claimed-via-story-
   * created count < cap) -- see get_founding_member_status(). */
  isOpen: boolean;
}

/**
 * Single source of truth for "what discount percent applies to this
 * checkout", shared between the real Stripe checkout route (the actual
 * charge) and the billing page's pre-checkout preview (what the
 * customer sees before clicking Subscribe) -- so the two can never
 * silently drift apart. Never stacks: picks the single highest
 * applicable rate. Single Story purchases never call this at all (see
 * src/app/api/billing/checkout/single-story/route.ts) -- that's how
 * "except Single Story" is enforced, not a flag checked in here.
 */
export function resolveDiscountPercent(input: {
  tenantType: TenantType;
  billingInterval: 'annual' | 'monthly';
  /** Founder-set ad hoc override for this one tenant, independent of
   * everything else below -- takes precedence over all of it when set. */
  specialDiscountPercent: number | null;
  hasPartnerCode: boolean;
  partnerCodeDiscountPercent: number;
  /** Whether THIS tenant actually claimed a Founding Member spot
   * (tenants.founding_member_discount). */
  foundingMemberDiscount: boolean;
  foundingProgram: FoundingProgramRates | null;
  /** True once this tenant's 'founding_phase' offer countdown (see
   * offer_countdowns, migration 0115) expired without a locked-in claim.
   * Only meaningful while foundingMemberDiscount is also true. Left
   * undefined/false by any caller that doesn't track the countdown (the
   * real Stripe checkout route never passes this -- it's out of scope
   * for that dormant flow, see docs around FEATURE_BILLING), which keeps
   * every such caller's behavior exactly as it was before this field
   * existed: an existing founding member is never retroactively
   * penalized by a caller that simply doesn't know about the timer. */
  foundingOfferExpired?: boolean;
}): number {
  if (input.specialDiscountPercent != null) return input.specialDiscountPercent;
  if (input.tenantType !== 'family') return 0;

  const candidates: number[] = [];
  if (input.hasPartnerCode) {
    candidates.push(input.partnerCodeDiscountPercent);
  }
  if (input.foundingMemberDiscount && input.foundingProgram && !input.foundingOfferExpired) {
    if (input.billingInterval === 'annual') {
      candidates.push(input.foundingProgram.annualPercent);
    } else if (input.hasPartnerCode) {
      // The founding monthly rate is partner-referred only -- a
      // non-partner founding member sees no discount on monthly billing
      // (annual is open to every founding member, partner or not).
      candidates.push(input.foundingProgram.monthlyPercent);
    }
  }
  // Once the program has closed, the standing post-cap rate now only
  // applies to partner-referred tenants -- a non-partner post-founding
  // tenant gets no automatic discount at all (just a pricing-urgency
  // notice instead; see PricingUrgencyNotice.tsx). Founder's explicit
  // call: this used to apply unconditionally (see commit extending it to
  // monthly billing), and was deliberately narrowed to partner-only.
  if (input.foundingProgram && !input.foundingProgram.isOpen && input.hasPartnerCode) {
    candidates.push(input.foundingProgram.standardPercent);
  }
  return candidates.length > 0 ? Math.max(...candidates) : 0;
}

/**
 * Picks which of a tenant's two already-resolved discount rates (annual
 * vs. monthly -- each computed separately via resolveDiscountPercent
 * above, since the two can legitimately differ, e.g. a founding member's
 * annual rate applies regardless of partner code while their monthly
 * rate is partner-only) applies for whichever interval is currently
 * selected in the billing UI. Shared by PlanClaimCard and BillingSection
 * so both read the exact same matrix instead of each re-deriving it.
 */
export function activeDiscountPercentForInterval(
  billingInterval: 'annual' | 'monthly',
  annualDiscountPercent: number,
  monthlyDiscountPercent: number,
): number {
  return billingInterval === 'annual' ? annualDiscountPercent : monthlyDiscountPercent;
}

/**
 * The exact discount math checkout itself applies (a single-period
 * percent-off, e.g. a Stripe coupon with `duration: 'once'`): round to
 * the nearest cent, never truncate. Shared by PlanClaimCard and
 * BillingSection's pre-checkout preview so a displayed price can never
 * drift from what real checkout charges -- the only thing that can
 * still differ is the *base* `cents` passed in, which is why both
 * callers must read it from the currency-specific plan row (see
 * `formatPriceAmount` below) rather than converting one currency's cents
 * into another at display time.
 */
export function discountedCents(baseCents: number, discountPercent: number): number {
  if (discountPercent <= 0) return baseCents;
  return Math.round((baseCents * (100 - discountPercent)) / 100);
}

/**
 * Formats a cents amount as a plain decimal string, showing cents only
 * when they're non-zero (e.g. 13200 -> "132", 7920 -> "79.20") -- every
 * full list price and every AED discounted price in this app's price
 * list lands on a whole unit, but a USD discounted price (e.g. $9.90,
 * $79.20) does not, and silently rounding that to "$10"/"$79" would
 * show the customer a different number than checkout actually charges.
 * Does not add a currency symbol/code -- callers prefix "$"/"AED " (or
 * whatever the locale calls for) themselves.
 */
export function formatPriceAmount(cents: number): string {
  const amount = cents / 100;
  return cents % 100 === 0 ? amount.toFixed(0) : amount.toFixed(2);
}
