import { describe, expect, it } from 'vitest';
import {
  AED_PER_USD,
  PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY,
  PARTNER_COMMISSION_RATE_RENEWAL,
  partnerOrderDedupeKey,
  sadaqahDedupeKey,
} from '@/lib/domain/partner-commission';

/**
 * These rates/peg are founder-locked constants (see the file's own
 * comment) -- this test exists to catch an accidental edit to one of
 * them, and to lock in the exact rounding behaviour
 * record_partner_order() (0063_partner_portal.sql) uses:
 * round(net_paid_minor * rate). Verified against the live record_partner_order
 * RPC directly too (not just this local arithmetic) as part of this
 * session's Stripe sandbox test pass -- see docs/DECISIONS.md.
 */
describe('partner commission rates', () => {
  it('is locked at 12% for a new subscription or Single Story purchase', () => {
    expect(PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY).toBe(0.12);
  });

  it('is locked at 6% for a renewal', () => {
    expect(PARTNER_COMMISSION_RATE_RENEWAL).toBe(0.06);
  });

  it('matches the exact rounding record_partner_order() does: round(net_paid_minor * rate)', () => {
    // AED 55.00 Single Story purchase -> round(5500 * 0.12) = 660 exactly.
    expect(Math.round(5500 * PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY)).toBe(660);
    // A non-round net paid amount, to prove this isn't coincidentally exact.
    expect(Math.round(10001 * PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY)).toBe(1200); // 1200.12 -> 1200
    expect(Math.round(9999 * PARTNER_COMMISSION_RATE_RENEWAL)).toBe(600); // 599.94 -> 600
  });

  it('pegs AED/USD at the UAE Central Bank fixed rate, not a floating one', () => {
    expect(AED_PER_USD).toBe(3.6725);
  });
});

describe('partnerOrderDedupeKey', () => {
  it('prefixes a checkout session id with "checkout:"', () => {
    expect(partnerOrderDedupeKey('checkout', 'cs_test_123')).toBe('checkout:cs_test_123');
  });

  it('prefixes an invoice id with "invoice:"', () => {
    expect(partnerOrderDedupeKey('invoice', 'in_test_456')).toBe('invoice:in_test_456');
  });

  it('produces different keys for the same Stripe object id under different kinds', () => {
    expect(partnerOrderDedupeKey('checkout', 'same_id')).not.toBe(partnerOrderDedupeKey('invoice', 'same_id'));
  });
});

describe('sadaqahDedupeKey', () => {
  it('is namespaced separately from partnerOrderDedupeKey for the same underlying object', () => {
    const stripeId = 'cs_test_789';
    expect(sadaqahDedupeKey('checkout', stripeId)).not.toBe(partnerOrderDedupeKey('checkout', stripeId));
    expect(sadaqahDedupeKey('checkout', stripeId)).toBe('sadaqah:checkout:cs_test_789');
  });
});
