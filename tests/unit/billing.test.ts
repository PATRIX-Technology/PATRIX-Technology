import { describe, expect, it } from 'vitest';
import {
  activeDiscountPercentForInterval,
  annualSavingsPercent,
  extractCheckoutMetadata,
  mapStripeSubscriptionStatus,
  planIsAvailableForTenant,
  resolveDiscountPercent,
  subscriptionFromStripe,
  type FoundingProgramRates,
  type StripeSubscriptionLike,
} from '@/lib/domain/billing';

function makeSubscription(overrides: Partial<StripeSubscriptionLike> = {}): StripeSubscriptionLike {
  return {
    id: 'sub_123',
    customer: 'cus_123',
    status: 'active',
    cancel_at_period_end: false,
    items: {
      data: [{ current_period_start: 1_700_000_000, current_period_end: 1_702_592_000 }],
    },
    ...overrides,
  };
}

describe('mapStripeSubscriptionStatus', () => {
  it.each([
    ['trialing', 'trialing'],
    ['active', 'active'],
    ['past_due', 'past_due'],
    ['canceled', 'canceled'],
    ['unpaid', 'canceled'],
    ['incomplete', 'incomplete'],
    ['incomplete_expired', 'incomplete'],
    ['paused', 'incomplete'],
  ] as const)('maps Stripe status %s to %s', (stripeStatus, expected) => {
    expect(mapStripeSubscriptionStatus(stripeStatus)).toBe(expected);
  });

  it('throws loudly on an unrecognised status rather than guessing', () => {
    // Stripe's status type has a forward-compatible string catch-all, so
    // this is a legal value at the type level — the runtime guard is what
    // actually protects us from writing an unmapped status to the DB.
    expect(() => mapStripeSubscriptionStatus('some_future_status')).toThrow(/Unhandled Stripe/);
  });
});

describe('subscriptionFromStripe', () => {
  it('maps a subscription with a string customer id', () => {
    const result = subscriptionFromStripe(makeSubscription(), 'tenant-1', 'plan-1');
    expect(result).toEqual({
      tenant_id: 'tenant-1',
      plan_id: 'plan-1',
      stripe_customer_id: 'cus_123',
      stripe_subscription_id: 'sub_123',
      status: 'active',
      current_period_start: new Date(1_700_000_000 * 1000).toISOString(),
      current_period_end: new Date(1_702_592_000 * 1000).toISOString(),
      cancel_at_period_end: false,
    });
  });

  it('unwraps an expanded customer object', () => {
    const result = subscriptionFromStripe(
      makeSubscription({ customer: { id: 'cus_expanded' } }),
      'tenant-1',
    );
    expect(result.stripe_customer_id).toBe('cus_expanded');
  });

  it('omits plan_id when not supplied (renewal events do not know the plan)', () => {
    const result = subscriptionFromStripe(makeSubscription(), 'tenant-1');
    expect(result).not.toHaveProperty('plan_id');
  });

  it('sets null periods when there is no subscription item (defensive edge case)', () => {
    const result = subscriptionFromStripe(makeSubscription({ items: { data: [] } }), 'tenant-1');
    expect(result.current_period_start).toBeNull();
    expect(result.current_period_end).toBeNull();
  });

  it('reflects cancel_at_period_end', () => {
    const result = subscriptionFromStripe(makeSubscription({ cancel_at_period_end: true }), 'tenant-1');
    expect(result.cancel_at_period_end).toBe(true);
  });
});

describe('extractCheckoutMetadata', () => {
  it('extracts tenant_id and plan_id from session metadata', () => {
    const result = extractCheckoutMetadata({ metadata: { tenant_id: 't1', plan_id: 'p1' } });
    expect(result).toEqual({ tenantId: 't1', planId: 'p1' });
  });

  it('throws when tenant_id is missing', () => {
    expect(() => extractCheckoutMetadata({ metadata: { plan_id: 'p1' } })).toThrow(/metadata/);
  });

  it('throws when metadata is null', () => {
    expect(() => extractCheckoutMetadata({ metadata: null })).toThrow(/metadata/);
  });
});

describe('planIsAvailableForTenant', () => {
  it('allows a nursery tenant to buy a nursery-audience plan', () => {
    expect(planIsAvailableForTenant({ audience: 'nursery' }, 'nursery')).toBe(true);
  });

  it('allows a family tenant to buy a family-audience plan', () => {
    expect(planIsAvailableForTenant({ audience: 'family' }, 'family')).toBe(true);
  });

  it('rejects a family tenant buying a nursery-audience plan', () => {
    expect(planIsAvailableForTenant({ audience: 'nursery' }, 'family')).toBe(false);
  });

  it('rejects a nursery tenant buying a family-audience plan', () => {
    expect(planIsAvailableForTenant({ audience: 'family' }, 'nursery')).toBe(false);
  });
});

describe('annualSavingsPercent', () => {
  it('computes ~20% savings for the Starter nursery plan (499/mo vs 4790/yr)', () => {
    expect(annualSavingsPercent({ price_monthly_cents: 49900, price_annual_cents: 479000 })).toBe(20);
  });

  it('computes ~17% savings for the Family plan ($9/mo vs $90/yr — exactly 2 months free)', () => {
    expect(annualSavingsPercent({ price_monthly_cents: 900, price_annual_cents: 9000 })).toBe(17);
  });

  it('returns 0 rather than dividing by zero when monthly price is 0', () => {
    expect(annualSavingsPercent({ price_monthly_cents: 0, price_annual_cents: 0 })).toBe(0);
  });

  it('returns a negative number if annual is somehow priced higher than 12 months (bad data, not hidden)', () => {
    expect(annualSavingsPercent({ price_monthly_cents: 1000, price_annual_cents: 13000 })).toBeLessThan(0);
  });
});

describe('resolveDiscountPercent', () => {
  const openProgram: FoundingProgramRates = {
    annualPercent: 40,
    monthlyPercent: 10,
    standardPercent: 10,
    isOpen: true,
  };
  const closedProgram: FoundingProgramRates = { ...openProgram, isOpen: false };
  const base = {
    tenantType: 'family' as const,
    specialDiscountPercent: null,
    hasPartnerCode: false,
    partnerCodeDiscountPercent: 10,
    foundingMemberDiscount: false,
    foundingProgram: null,
  };

  it('returns 0 with nothing applicable', () => {
    expect(resolveDiscountPercent({ ...base, billingInterval: 'annual' })).toBe(0);
  });

  it('an ad hoc special_discount_percent always wins, even for nursery', () => {
    expect(
      resolveDiscountPercent({ ...base, tenantType: 'nursery', billingInterval: 'annual', specialDiscountPercent: 25 }),
    ).toBe(25);
  });

  it('nursery gets nothing from the family-only program/partner rates', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        tenantType: 'nursery',
        billingInterval: 'annual',
        hasPartnerCode: true,
        foundingMemberDiscount: true,
        foundingProgram: closedProgram,
      }),
    ).toBe(0);
  });

  it('a claimed Founding Member spot gets 40% annual regardless of partner code, while the program is open', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'annual',
        foundingMemberDiscount: true,
        foundingProgram: openProgram,
      }),
    ).toBe(40);
  });

  it('a claimed Founding Member spot gets no monthly discount unless referred by a partner', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'monthly',
        foundingMemberDiscount: true,
        foundingProgram: openProgram,
      }),
    ).toBe(0);
  });

  it('a claimed Founding Member spot gets 10% monthly when referred by a partner', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'monthly',
        hasPartnerCode: true,
        foundingMemberDiscount: true,
        foundingProgram: openProgram,
      }),
    ).toBe(10);
  });

  it('a partner code alone gets the flat partner rate', () => {
    expect(resolveDiscountPercent({ ...base, billingInterval: 'annual', hasPartnerCode: true })).toBe(10);
  });

  it('a late signup with no claim and no partner code gets 0 while the program is still open', () => {
    expect(resolveDiscountPercent({ ...base, billingInterval: 'annual', foundingProgram: openProgram })).toBe(0);
  });

  it('once the program is closed, a non-partner family tenant with no claim gets nothing (just an urgency notice in the UI)', () => {
    expect(resolveDiscountPercent({ ...base, billingInterval: 'annual', foundingProgram: closedProgram })).toBe(0);
  });

  it('once the program is closed, a partner-referred tenant still gets the standing rate on annual', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'annual',
        hasPartnerCode: true,
        foundingProgram: { ...closedProgram, standardPercent: 15 },
      }),
    ).toBe(15);
  });

  it('once the program is closed, a partner-referred tenant also gets the standing rate on monthly', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'monthly',
        hasPartnerCode: true,
        foundingProgram: { ...closedProgram, standardPercent: 15 },
      }),
    ).toBe(15);
  });

  it('once the program is closed, a non-partner tenant gets nothing on monthly either', () => {
    expect(resolveDiscountPercent({ ...base, billingInterval: 'monthly', foundingProgram: closedProgram })).toBe(0);
  });

  it('a founding member whose offer countdown expired unclaimed loses the founding rate, falling back to 0 (non-partner, program closed)', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'annual',
        foundingMemberDiscount: true,
        foundingProgram: closedProgram,
        foundingOfferExpired: true,
      }),
    ).toBe(0);
  });

  it('a founding member whose offer countdown has not expired (or never started) keeps the founding rate', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'annual',
        foundingMemberDiscount: true,
        foundingProgram: openProgram,
        foundingOfferExpired: false,
      }),
    ).toBe(40);
  });

  it('never stacks -- a claimed spot plus a partner code takes whichever is higher, not the sum', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'monthly',
        hasPartnerCode: true,
        foundingMemberDiscount: true,
        foundingProgram: openProgram,
      }),
    ).toBe(10);
  });

  it('a standing rate of 0 disables the post-cap discount entirely', () => {
    expect(
      resolveDiscountPercent({
        ...base,
        billingInterval: 'annual',
        foundingProgram: { ...closedProgram, standardPercent: 0 },
      }),
    ).toBe(0);
  });
});

describe('activeDiscountPercentForInterval', () => {
  // This is the exact selection logic PlanClaimCard and BillingSection
  // both use to pick which of a tenant's two already-resolved rates
  // (annual vs. monthly, from resolveDiscountPercent above) applies for
  // whichever interval is currently toggled in the UI -- covers the full
  // founding/post-founding/partner matrix at the component layer.

  it('picks the annual rate when annual is selected, ignoring the monthly rate', () => {
    expect(activeDiscountPercentForInterval('annual', 40, 0)).toBe(40);
  });

  it('picks the monthly rate when monthly is selected, ignoring the annual rate', () => {
    expect(activeDiscountPercentForInterval('monthly', 40, 10)).toBe(10);
  });

  it('founding phase, non-partner: 40% annual, 0% monthly', () => {
    expect(activeDiscountPercentForInterval('annual', 40, 0)).toBe(40);
    expect(activeDiscountPercentForInterval('monthly', 40, 0)).toBe(0);
  });

  it('founding phase, partner-referred: 40% annual, 10% monthly', () => {
    expect(activeDiscountPercentForInterval('annual', 40, 10)).toBe(40);
    expect(activeDiscountPercentForInterval('monthly', 40, 10)).toBe(10);
  });

  it('post-founding, partner-referred: 10% on both annual and monthly', () => {
    expect(activeDiscountPercentForInterval('annual', 10, 10)).toBe(10);
    expect(activeDiscountPercentForInterval('monthly', 10, 10)).toBe(10);
  });

  it('post-founding, non-partner: 0% on both annual and monthly', () => {
    expect(activeDiscountPercentForInterval('annual', 0, 0)).toBe(0);
    expect(activeDiscountPercentForInterval('monthly', 0, 0)).toBe(0);
  });
});
