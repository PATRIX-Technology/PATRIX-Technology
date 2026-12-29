import { afterEach, describe, expect, it, vi } from 'vitest';
import { isStripeLiveMode } from '@/lib/billing/stripe';

describe('isStripeLiveMode', () => {
  const originalMode = process.env.STRIPE_MODE;

  afterEach(() => {
    if (originalMode === undefined) delete process.env.STRIPE_MODE;
    else process.env.STRIPE_MODE = originalMode;
  });

  it('is false when STRIPE_MODE is unset', () => {
    delete process.env.STRIPE_MODE;
    expect(isStripeLiveMode()).toBe(false);
  });

  it('is false in test mode', () => {
    process.env.STRIPE_MODE = 'test';
    expect(isStripeLiveMode()).toBe(false);
  });

  it('is true only when STRIPE_MODE is exactly "live"', () => {
    process.env.STRIPE_MODE = 'live';
    expect(isStripeLiveMode()).toBe(true);
  });

  it('is false for anything else, including a near-miss value', () => {
    process.env.STRIPE_MODE = 'Live';
    expect(isStripeLiveMode()).toBe(false);
  });
});

/**
 * Regression coverage for the exact bug a production cutover exposed:
 * getStripeClient()'s safety guard used to compare against 'test'
 * instead of 'live', so STRIPE_MODE=live + a real sk_live_ key (the
 * actual go-live configuration isStripeLiveMode() above requires)
 * threw and refused to initialize -- the one env-var combination that
 * must work for "swap keys and go" to be true. Dynamic import +
 * vi.resetModules() per case because flags.billing and the cached
 * Stripe client are both module-level state fixed at first import.
 */
describe('getStripeClient live-key guard', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
  });

  async function freshGetStripeClient() {
    vi.resetModules();
    return (await import('@/lib/billing/stripe')).getStripeClient;
  }

  it('does not throw for a live key when STRIPE_MODE=live (the real go-live config)', async () => {
    process.env.FEATURE_BILLING = 'true';
    process.env.STRIPE_MODE = 'live';
    process.env.STRIPE_SECRET_KEY = 'sk_live_dummy_key_never_used_for_a_real_call';
    const getStripeClient = await freshGetStripeClient();
    expect(() => getStripeClient()).not.toThrow();
  });

  it('throws for a live key when STRIPE_MODE is left at "test" (the leak this guard exists to close)', async () => {
    process.env.FEATURE_BILLING = 'true';
    process.env.STRIPE_MODE = 'test';
    process.env.STRIPE_SECRET_KEY = 'sk_live_dummy_key_never_used_for_a_real_call';
    const getStripeClient = await freshGetStripeClient();
    expect(() => getStripeClient()).toThrow(/Refusing to initialise Stripe/);
  });

  it('throws for a live key when STRIPE_MODE is unset', async () => {
    process.env.FEATURE_BILLING = 'true';
    delete process.env.STRIPE_MODE;
    process.env.STRIPE_SECRET_KEY = 'sk_live_dummy_key_never_used_for_a_real_call';
    const getStripeClient = await freshGetStripeClient();
    expect(() => getStripeClient()).toThrow(/Refusing to initialise Stripe/);
  });

  it('never throws this guard for a test key, in any mode', async () => {
    process.env.FEATURE_BILLING = 'true';
    process.env.STRIPE_MODE = 'live';
    process.env.STRIPE_SECRET_KEY = 'sk_test_dummy_key_never_used_for_a_real_call';
    const getStripeClient = await freshGetStripeClient();
    expect(() => getStripeClient()).not.toThrow();
  });
});
