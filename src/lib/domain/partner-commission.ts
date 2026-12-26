/**
 * Flat commission rates, locked by founder instruction (not owner-
 * configurable, unlike the payout hold period / minimum payout threshold
 * in `platform_finance_config`): 12% on a new subscription, an upgrade,
 * or a Single Story purchase; 6% on every subsequent renewal. Computed
 * on net paid AFTER discount — see record_partner_order() in
 * 0063_partner_portal.sql, which does the actual multiplication.
 */
export const PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY = 0.12;
export const PARTNER_COMMISSION_RATE_RENEWAL = 0.06;

/**
 * Deterministic dedupe keys for partner_orders/sadaqah_ledger, built from
 * a Stripe object id that's stable across a retried webhook delivery (a
 * Checkout Session id for a new purchase, an Invoice id for a renewal) --
 * never from anything we generate ourselves, so two independent webhook
 * deliveries for the same underlying charge always collide on the same
 * key and the second is a harmless no-op (see the `on conflict ... do
 * nothing` in both RPCs).
 */
export function partnerOrderDedupeKey(kind: 'checkout' | 'invoice', stripeObjectId: string): string {
  return `${kind}:${stripeObjectId}`;
}

export function sadaqahDedupeKey(kind: 'checkout' | 'invoice', stripeObjectId: string): string {
  return `sadaqah:${kind}:${stripeObjectId}`;
}
