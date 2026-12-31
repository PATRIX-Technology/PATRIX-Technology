import { describe, expect, it } from 'vitest';
import { discountedCents, formatPriceAmount } from '@/lib/domain/billing';

/**
 * The full published family price list (docs/en/pricing.md), checked
 * directly against `discountedCents`/`formatPriceAmount` -- the exact
 * same two functions PlanClaimCard and BillingSection call to render a
 * price, and the exact math a single-period percent-off Stripe coupon
 * applies at real checkout (see resolveDiscountPercent's own comment in
 * src/lib/domain/billing.ts). A displayed price and a charged price can
 * only diverge here if the *base* cents passed in is wrong -- which is
 * why every row below is each plan's own real, currency-specific
 * `plans`/`single_story_pricing` cents, never one converted from the
 * other (see docs/DECISIONS.md "AED prices read from their own plan
 * rows, not converted from USD").
 */
const FAMILY_USD = { monthly: 1100, annual: 13200 };
const FAMILY_PLUS_USD = { monthly: 2200, annual: 26400 };
const FAMILY_AED = { monthly: 4000, annual: 48000 };
const FAMILY_PLUS_AED = { monthly: 8000, annual: 96000 };
const SINGLE_STORY_USD_CENTS = 1500;
const SINGLE_STORY_AED_CENTS = 5500;

function priceString(cents: number, currency: 'USD' | 'AED'): string {
  const amount = formatPriceAmount(cents);
  return currency === 'AED' ? `AED ${amount}` : `$${amount}`;
}

describe('full price list, undiscounted', () => {
  it.each([
    [FAMILY_USD.monthly, 'USD', '$11'],
    [FAMILY_USD.annual, 'USD', '$132'],
    [FAMILY_PLUS_USD.monthly, 'USD', '$22'],
    [FAMILY_PLUS_USD.annual, 'USD', '$264'],
    [FAMILY_AED.monthly, 'AED', 'AED 40'],
    [FAMILY_AED.annual, 'AED', 'AED 480'],
    [FAMILY_PLUS_AED.monthly, 'AED', 'AED 80'],
    [FAMILY_PLUS_AED.annual, 'AED', 'AED 960'],
    [SINGLE_STORY_USD_CENTS, 'USD', '$15'],
    [SINGLE_STORY_AED_CENTS, 'AED', 'AED 55'],
  ] as const)('%i cents (%s) displays as %s', (cents, currency, expected) => {
    expect(priceString(cents, currency)).toBe(expected);
  });
});

describe('first-20 founding families: 40% off annual, first payment only', () => {
  it.each([
    [FAMILY_USD.annual, 'USD', '$79.20'],
    [FAMILY_PLUS_USD.annual, 'USD', '$158.40'],
    [FAMILY_AED.annual, 'AED', 'AED 288'],
    [FAMILY_PLUS_AED.annual, 'AED', 'AED 576'],
  ] as const)('annual %i cents (%s) at 40%% off displays as %s', (baseCents, currency, expected) => {
    expect(priceString(discountedCents(baseCents, 40), currency)).toBe(expected);
  });
});

describe('partner code: 10% off, any family (within or past the first-20 cap)', () => {
  it.each([
    [FAMILY_USD.annual, 'USD', '$118.80'],
    [FAMILY_PLUS_USD.annual, 'USD', '$237.60'],
    [FAMILY_AED.annual, 'AED', 'AED 432'],
    [FAMILY_PLUS_AED.annual, 'AED', 'AED 864'],
  ] as const)('annual %i cents (%s) at 10%% off displays as %s', (baseCents, currency, expected) => {
    expect(priceString(discountedCents(baseCents, 10), currency)).toBe(expected);
  });

  it.each([
    [FAMILY_USD.monthly, 'USD', '$9.90'],
    [FAMILY_PLUS_USD.monthly, 'USD', '$19.80'],
    [FAMILY_AED.monthly, 'AED', 'AED 36'],
    [FAMILY_PLUS_AED.monthly, 'AED', 'AED 72'],
  ] as const)('monthly %i cents (%s) at 10%% off displays as %s', (baseCents, currency, expected) => {
    expect(priceString(discountedCents(baseCents, 10), currency)).toBe(expected);
  });
});

describe('Single Story: never discounted, regardless of founding/partner status', () => {
  it.each([
    [0, 'USD', '$15'],
    [40, 'USD', '$15'],
    [10, 'USD', '$15'],
    [0, 'AED', 'AED 55'],
    [40, 'AED', 'AED 55'],
    [10, 'AED', 'AED 55'],
  ] as const)(
    'ignores any discount percent passed in (%i%%, %s) -- callers must never call discountedCents for Single Story',
    (_discountPercentNeverApplied, currency, expected) => {
      // Single Story's own display code (PlanClaimCard.tsx) never calls
      // discountedCents at all -- this just documents, in the same
      // price-matrix style as the rest of this file, that its two real
      // prices are exactly the plain list prices above.
      const cents = currency === 'USD' ? SINGLE_STORY_USD_CENTS : SINGLE_STORY_AED_CENTS;
      expect(priceString(cents, currency)).toBe(expected);
    },
  );
});

describe('formatPriceAmount', () => {
  it('shows no decimals when the amount is a whole unit', () => {
    expect(formatPriceAmount(13200)).toBe('132');
    expect(formatPriceAmount(48000)).toBe('480');
  });

  it('shows exactly two decimals when the amount has cents', () => {
    expect(formatPriceAmount(7920)).toBe('79.20');
    expect(formatPriceAmount(990)).toBe('9.90');
  });
});

describe('discountedCents', () => {
  it('rounds to the nearest cent, matching a single-period percent-off coupon', () => {
    expect(discountedCents(13200, 40)).toBe(7920);
    expect(discountedCents(1100, 10)).toBe(990);
  });

  it('returns the base amount unchanged when there is no discount', () => {
    expect(discountedCents(13200, 0)).toBe(13200);
  });
});
