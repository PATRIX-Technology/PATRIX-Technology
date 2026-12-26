import { beforeAll, describe, expect, it, vi } from 'vitest';
import Stripe from 'stripe';

/**
 * Proves the webhook route's AUTHENTICITY gate (see its own module
 * comment in src/app/api/billing/webhook/route.ts) actually rejects
 * what it claims to: no signature header, a tampered/invalid signature,
 * and the feature flag being off -- all before ever touching Supabase,
 * so these are safe to exercise with no real Supabase credentials. A
 * correctly-signed event is also proven to pass `constructEvent` (the
 * exact call the route makes) using Stripe's own
 * `generateTestHeaderString` helper, the officially supported way to
 * produce a header this verification accepts -- without needing a live
 * Stripe secret key or any network call, since signing/verifying a
 * webhook payload is pure HMAC, done locally by the SDK.
 *
 * Deliberately does not exercise what happens *after* a valid signature
 * (the DB writes) -- that requires real Supabase service-role
 * credentials this test environment does not have. See
 * record_partner_order/resolve_partner_referral_code's own coverage
 * (verified directly against the live RPCs, not here) for that half.
 */
describe('stripe webhook signature verification', () => {
  const webhookSecret = 'whsec_test_only_1234567890abcdef';
  const payload = JSON.stringify({
    id: 'evt_test_signature_check',
    object: 'event',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_signature_check' } },
  });

  beforeAll(() => {
    process.env.FEATURE_BILLING = 'true';
    process.env.STRIPE_SECRET_KEY = 'sk_test_dummy_key_for_local_signature_check_only';
    process.env.STRIPE_WEBHOOK_SECRET = webhookSecret;
  });

  async function postToWebhook(body: string, headers: Record<string, string>) {
    const { POST } = await import('@/app/api/billing/webhook/route');
    const request = new Request('http://localhost/api/billing/webhook', {
      method: 'POST',
      headers,
      body,
    });
    return POST(request);
  }

  it('accepts a payload signed with the real STRIPE_WEBHOOK_SECRET (same call the route makes)', () => {
    // Exercises stripe.webhooks.constructEvent directly, the exact
    // function route.ts calls at line 48 -- not a reimplementation.
    const stripe = new Stripe('sk_test_dummy_key_for_local_signature_check_only');
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
    const event = stripe.webhooks.constructEvent(payload, header, webhookSecret);
    expect(event.id).toBe('evt_test_signature_check');
    expect(event.type).toBe('checkout.session.completed');
  });

  it('constructEvent rejects the same payload signed with the WRONG secret', () => {
    const stripe = new Stripe('sk_test_dummy_key_for_local_signature_check_only');
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_a_completely_different_secret' });
    expect(() => stripe.webhooks.constructEvent(payload, header, webhookSecret)).toThrow(/signature/i);
  });

  it('route returns 400 when the Stripe-Signature header is missing entirely', async () => {
    const response = await postToWebhook(payload, { 'content-type': 'application/json' });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toMatch(/Missing Stripe-Signature/);
  });

  it('route returns 400 for a syntactically-present but invalid signature', async () => {
    const response = await postToWebhook(payload, {
      'content-type': 'application/json',
      'stripe-signature': 't=1700000000,v1=not_a_real_signature',
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toMatch(/Invalid signature/);
  });

  it('route returns 400 for a signature produced with the wrong secret (forged-event attempt)', async () => {
    const stripe = new Stripe('sk_test_dummy_key_for_local_signature_check_only');
    const forgedHeader = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_attacker_does_not_know_the_real_secret',
    });
    const response = await postToWebhook(payload, {
      'content-type': 'application/json',
      'stripe-signature': forgedHeader,
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toMatch(/Invalid signature/);
  });

  it('route returns 501 when FEATURE_BILLING is off, before ever checking the signature', async () => {
    // flags.billing is computed once at module load, so forcing a fresh
    // module instance (and re-importing after flipping the env var) is
    // required to actually observe the off state here -- otherwise this
    // would silently reuse the already-cached true value from above.
    vi.resetModules();
    process.env.FEATURE_BILLING = 'false';
    try {
      const { POST } = await import('@/app/api/billing/webhook/route');
      const request = new Request('http://localhost/api/billing/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
      });
      const response = await POST(request);
      expect(response.status).toBe(501);
    } finally {
      process.env.FEATURE_BILLING = 'true';
      vi.resetModules();
    }
  });
});
