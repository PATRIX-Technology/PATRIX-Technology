import { afterEach, describe, expect, it } from 'vitest';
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
