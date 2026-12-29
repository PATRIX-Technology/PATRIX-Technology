import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { getStripeClient, getStripeWebhookSecret } from '@/lib/billing/stripe';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { extractCheckoutMetadata, subscriptionFromStripe } from '@/lib/domain/billing';
import { flags } from '@/lib/flags';
import { notifyOwnerOfPaidOrder, notifyOwnerOfPaidPrintOrderBatch } from '@/lib/notifications/email';
import { getPrintOrderDeliveryFeeMinor, type PrintOrderCurrency } from '@/lib/domain/print-orders';
import {
  PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY,
  PARTNER_COMMISSION_RATE_RENEWAL,
  partnerOrderDedupeKey,
  sadaqahDedupeKey,
} from '@/lib/domain/partner-commission';

export const runtime = 'nodejs';

/**
 * Stripe webhook endpoint. Two guarantees this route exists to provide:
 *
 * 1. IDEMPOTENCY: Stripe retries webhook deliveries, and can deliver the
 *    same event more than once. We record every processed event id in
 *    `stripe_webhook_events` (primary key = stripe_event_id) BEFORE doing
 *    any other write; a duplicate delivery hits a primary-key conflict
 *    and is treated as an already-handled no-op rather than double
 *    -applying a subscription change. See docs/DECISIONS.md.
 * 2. AUTHENTICITY: the raw request body is verified against
 *    STRIPE_WEBHOOK_SECRET via Stripe's own signature check
 *    (`stripe.webhooks.constructEvent`) before any of its contents are
 *    trusted — this is what stops anyone who isn't Stripe from forging a
 *    "subscription activated" event.
 */
export async function POST(request: Request) {
  if (!flags.billing) {
    return NextResponse.json({ error: 'Billing is not enabled on this deployment.' }, { status: 501 });
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing Stripe-Signature header.' }, { status: 400 });
  }

  const rawBody = await request.text();
  const stripe = getStripeClient();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, getStripeWebhookSecret());
  } catch (error) {
    return NextResponse.json({ error: `Invalid signature: ${(error as Error).message}` }, { status: 400 });
  }

  const serviceClient = createSupabaseServiceRoleClient();

  const { error: idempotencyError } = await serviceClient
    .from('stripe_webhook_events')
    .insert({ stripe_event_id: event.id, event_type: event.type, livemode: event.livemode });

  if (idempotencyError) {
    if (idempotencyError.code === '23505') {
      // Already processed this exact event id — safe no-op.
      return NextResponse.json({ received: true, duplicate: true });
    }
    return NextResponse.json({ error: idempotencyError.message }, { status: 500 });
  }

  try {
    await handleEvent(serviceClient, event);
  } catch (error) {
    // The event IS recorded above even on handler failure — we deliberately
    // do not want Stripe endlessly retrying an event whose data we can't
    // make sense of (e.g. missing metadata); that failure gets surfaced in
    // application logs for a human to look at instead. Handlers that hit a
    // transient error (a dropped DB connection) should throw before the
    // idempotency insert in a future revision if retry-on-transient-failure
    // becomes a requirement.
    console.error('Stripe webhook handler error', event.type, error);
  }

  return NextResponse.json({ received: true });
}

async function handleEvent(
  serviceClient: ReturnType<typeof createSupabaseServiceRoleClient>,
  event: Stripe.Event,
): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;

      // A print order's Checkout session is mode: 'payment' (see
      // /api/print-orders/checkout) and carries batch_id metadata instead
      // of tenant_id/plan_id -- handle it separately before
      // extractCheckoutMetadata, which THROWS when plan_id is missing
      // (that throw is correct for a subscription session with bad
      // metadata; it would be wrong to let it fire for a session that was
      // never a subscription purchase in the first place). One checkout
      // session can cover several stories (a bulk print order) -- every
      // print_orders row sharing that batch_id gets marked paid together,
      // then the owner is notified once with the whole order, not once
      // per story. See docs/DECISIONS.md "Bulk print ordering, paid
      // online, replaces the WhatsApp no-payment bypass".
      if (session.mode === 'payment') {
        // A Single Story purchase (see /api/billing/checkout/single-story)
        // is also mode: 'payment', disambiguated from a print order by
        // purchase_type metadata rather than batch_id. Grants exactly 1
        // story credit via the same quotas-increment mechanic
        // claim_founding_member_spot uses for its free-story grant, plus
        // partner commission (if a referral code was used) and a flat
        // Sadaqah accrual -- both idempotent via dedupe_key, so a retried
        // delivery of this same event is a harmless no-op.
        if (session.metadata?.purchase_type === 'single_story') {
          const tenantId = session.metadata.tenant_id;
          if (!tenantId) throw new Error(`Single Story checkout session ${session.id} is missing tenant_id metadata.`);

          const { data: quotaRow } = await serviceClient
            .from('quotas')
            .select('stories_included_this_period')
            .eq('tenant_id', tenantId)
            .maybeSingle();
          if (quotaRow) {
            const { error: quotaError } = await serviceClient
              .from('quotas')
              .update({ stories_included_this_period: quotaRow.stories_included_this_period + 1 })
              .eq('tenant_id', tenantId);
            if (quotaError) throw quotaError;
          } else {
            const { error: quotaInsertError } = await serviceClient
              .from('quotas')
              .insert({ tenant_id: tenantId, stories_included_this_period: 1, stories_used_this_period: 0 });
            if (quotaInsertError) throw quotaInsertError;
          }

          const partnerId = session.metadata.partner_id;
          const paymentIntentId =
            typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
          const amountMinor = session.amount_total ?? 0;
          const currency = (session.currency ?? 'aed').toUpperCase();

          let referralCode: string | null = null;
          let singleStoryCommissionMinor: number | null = null;
          if (partnerId) {
            const { error: partnerOrderError } = await serviceClient.rpc('record_partner_order', {
              partner_id_in: partnerId,
              tenant_id_in: tenantId,
              order_type_in: 'single_story',
              dedupe_key_in: partnerOrderDedupeKey('checkout', session.id),
              gross_amount_minor_in: amountMinor,
              net_paid_amount_minor_in: amountMinor,
              currency_in: currency,
              commission_rate_in: PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY,
              stripe_payment_intent_id_in: paymentIntentId ?? null,
              stripe_checkout_session_id_in: session.id,
              livemode_in: event.livemode,
            });
            if (partnerOrderError) throw partnerOrderError;
            singleStoryCommissionMinor = Math.round(amountMinor * PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY);

            const { data: partnerRow } = await serviceClient
              .from('partners')
              .select('referral_code')
              .eq('id', partnerId)
              .maybeSingle();
            referralCode = partnerRow?.referral_code ?? null;
          }

          const { error: ledgerError } = await serviceClient.from('platform_order_ledger').insert({
            tenant_id: tenantId,
            order_type: 'single_story',
            dedupe_key: partnerOrderDedupeKey('checkout', session.id),
            gross_amount_minor: amountMinor,
            net_paid_amount_minor: amountMinor,
            currency,
            partner_id: partnerId ?? null,
            commission_amount_minor: singleStoryCommissionMinor,
            livemode: event.livemode,
          });
          if (ledgerError) throw ledgerError;

          const { error: sadaqahError } = await serviceClient.rpc('accrue_sadaqah', {
            dedupe_key_in: sadaqahDedupeKey('checkout', session.id),
            source_type_in: 'single_story',
            tenant_id_in: tenantId,
            livemode_in: event.livemode,
          });
          if (sadaqahError) throw sadaqahError;

          const { data: singleStoryTenant } = await serviceClient.from('tenants').select('name').eq('id', tenantId).maybeSingle();
          await notifyOwnerOfPaidOrder({
            tenantName: singleStoryTenant?.name ?? 'Unknown organisation',
            orderType: 'single_story',
            amountMinor,
            currency,
            customerEmail: session.customer_details?.email,
            customerPhone: session.customer_details?.phone,
            referralCode,
          });

          break;
        }

        const batchId = session.metadata?.batch_id;
        if (!batchId) return;

        const paymentIntentId =
          typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;

        const { data: updatedOrders, error } = await serviceClient
          .from('print_orders')
          .update({ status: 'paid', stripe_payment_intent_id: paymentIntentId ?? null })
          .eq('batch_id', batchId)
          .eq('status', 'pending')
          .select(
            'id, story_id, currency, amount_minor, shipping_name, shipping_phone, shipping_address_line1, shipping_address_line2, shipping_city, shipping_country, tenant_id, tenants(name), stories!print_orders_story_id_fkey(theme_key, locale, children!stories_child_id_fkey(first_name, arabic_first_name))',
          );
        if (error) throw error;

        // Idempotency: a retried webhook delivery for an already-paid
        // batch updates zero rows the second time (the .eq('status',
        // 'pending') above), so updatedOrders is empty and this is a
        // no-op rather than a duplicate notification.
        if (updatedOrders && updatedOrders.length > 0) {
          const first = updatedOrders[0]!;
          const tenant = first.tenants as unknown as { name: string } | null;

          const { data: templateRows } = await serviceClient
            .from('story_theme_templates')
            .select('theme_key, locale, title')
            .in(
              'theme_key',
              updatedOrders.map((o) => (o.stories as unknown as { theme_key: string }).theme_key),
            );
          const titleByThemeLocale = new Map(
            (templateRows ?? []).map((row) => [`${row.theme_key}:${row.locale}`, row.title]),
          );

          const items = updatedOrders.map((order) => {
            const story = order.stories as unknown as {
              theme_key: string;
              locale: string;
              children: { first_name: string; arabic_first_name: string | null } | null;
            };
            const childName = (story.locale === 'ar' && story.children?.arabic_first_name) || story.children?.first_name || '';
            const storyTitle =
              titleByThemeLocale.get(`${story.theme_key}:${story.locale}`) ?? story.theme_key.replace(/_/g, ' ');
            return { childName, storyTitle, locale: story.locale };
          });

          // Pure function of order size/currency, same as at checkout time
          // (see getPrintOrderDeliveryFeeMinor's own docs) -- recomputed
          // here rather than read from a stored column so this total can
          // never drift from what Stripe actually charged.
          const deliveryFeeMinor = getPrintOrderDeliveryFeeMinor(
            updatedOrders.length,
            first.currency as PrintOrderCurrency,
          );

          await notifyOwnerOfPaidPrintOrderBatch({
            batchId,
            tenantName: tenant?.name ?? 'Unknown organisation',
            currency: first.currency,
            totalAmountMinor: updatedOrders.reduce((sum, o) => sum + o.amount_minor, 0) + deliveryFeeMinor,
            deliveryFeeMinor,
            shippingName: first.shipping_name,
            shippingPhone: first.shipping_phone,
            shippingAddress: [
              first.shipping_address_line1,
              first.shipping_address_line2,
              first.shipping_city,
              first.shipping_country,
            ]
              .filter(Boolean)
              .join(', '),
            items,
          });
        }
        break;
      }

      const { tenantId, planId } = extractCheckoutMetadata(session);
      if (!session.subscription) return;

      const stripe = getStripeClient();
      const subscriptionId =
        typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);

      const upsert = subscriptionFromStripe(subscription, tenantId, planId);
      const { error } = await serviceClient.from('subscriptions').upsert(upsert, { onConflict: 'tenant_id' });
      if (error) throw error;

      // The subscription row now reflects which plan they bought, but that
      // alone does nothing to what they can actually use — quotas is a
      // separate table, checked independently by consume_story_quota
      // before every story generation. Without this, a tenant who just
      // paid for e.g. Growth (100 stories/month) would still be capped at
      // whatever their quota already was (1, from the free trial), unable
      // to use the plan they just bought. sync_quota_to_plan (0016) gives
      // them the full allowance for a fresh period matching Stripe's own.
      const periodStart = upsert.current_period_start ?? new Date().toISOString();
      const periodEnd = upsert.current_period_end ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const { error: quotaError } = await serviceClient.rpc('sync_quota_to_plan', {
        target_tenant_id: tenantId,
        target_plan_id: planId,
        new_period_start: periodStart,
        new_period_end: periodEnd,
      });
      if (quotaError) throw quotaError;

      // Referral reward — see docs/DECISIONS.md "Referral program
      // replaces gifting". reward_referral is a no-op unless this
      // tenant was referred and hasn't been rewarded yet, so this is
      // safe to call on every checkout (first subscription, a later
      // upgrade, or a renewal that goes through a fresh session).
      const { error: referralError } = await serviceClient.rpc('reward_referral', {
        target_tenant_id: tenantId,
        target_plan_id: planId,
      });
      if (referralError) throw referralError;

      // Coupon redemption count — this was never actually incremented
      // anywhere in the codebase despite coupons.times_redeemed /
      // max_redemptions existing specifically to cap an offer like
      // "first 10 nurseries only" (validateCoupon reads times_redeemed,
      // but nothing wrote to it). Harmless while no coupon had been
      // created in Stripe yet; a real gap now that Founding Partner
      // checkout actually runs through here. This whole event only
      // processes once per Stripe event id (see the idempotency insert
      // above this handler), so a plain increment is safe — no risk of
      // double-counting a retried delivery. See docs/DECISIONS.md
      // "Coupon redemption count was never incremented".
      const couponCode = session.metadata?.coupon_code;
      if (couponCode) {
        const { data: coupon } = await serviceClient
          .from('coupons')
          .select('times_redeemed')
          .eq('code', couponCode)
          .maybeSingle();
        if (coupon) {
          const { error: couponError } = await serviceClient
            .from('coupons')
            .update({ times_redeemed: coupon.times_redeemed + 1 })
            .eq('code', couponCode);
          if (couponError) throw couponError;
        }
      }

      // Partner commission on this first invoice, if a referral code was
      // used at checkout -- see record_partner_order() in
      // 0063_partner_portal.sql. amount_total on a subscription-mode
      // Checkout Session is exactly what the customer paid for this first
      // invoice (post-discount), so it doubles as net_paid directly with
      // no separate Invoice fetch needed; amount_subtotal is the
      // pre-discount gross, for bookkeeping only.
      const partnerId = session.metadata?.partner_id;
      const newSubGrossMinor = session.amount_subtotal ?? session.amount_total ?? 0;
      const newSubNetMinor = session.amount_total ?? 0;
      const newSubCurrency = (session.currency ?? 'aed').toUpperCase();
      let newSubscriptionReferralCode: string | null = null;
      let newSubscriptionCommissionMinor: number | null = null;
      if (partnerId) {
        const { error: partnerOrderError } = await serviceClient.rpc('record_partner_order', {
          partner_id_in: partnerId,
          tenant_id_in: tenantId,
          order_type_in: 'subscription_new',
          dedupe_key_in: partnerOrderDedupeKey('checkout', session.id),
          gross_amount_minor_in: newSubGrossMinor,
          net_paid_amount_minor_in: newSubNetMinor,
          currency_in: newSubCurrency,
          commission_rate_in: PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY,
          stripe_checkout_session_id_in: session.id,
          stripe_subscription_id_in: subscriptionId,
          livemode_in: event.livemode,
        });
        if (partnerOrderError) throw partnerOrderError;
        newSubscriptionCommissionMinor = Math.round(newSubNetMinor * PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY);

        const { data: partnerRow } = await serviceClient
          .from('partners')
          .select('referral_code')
          .eq('id', partnerId)
          .maybeSingle();
        newSubscriptionReferralCode = partnerRow?.referral_code ?? null;
      }

      const { error: newSubLedgerError } = await serviceClient.from('platform_order_ledger').insert({
        tenant_id: tenantId,
        order_type: 'subscription_new',
        dedupe_key: partnerOrderDedupeKey('checkout', session.id),
        gross_amount_minor: newSubGrossMinor,
        net_paid_amount_minor: newSubNetMinor,
        currency: newSubCurrency,
        partner_id: partnerId ?? null,
        commission_amount_minor: newSubscriptionCommissionMinor,
        livemode: event.livemode,
      });
      if (newSubLedgerError) throw newSubLedgerError;

      // Sadaqah accrues on every paid subscription event, new or renewal
      // (see accrue_sadaqah() in 0064_owner_finance_sadaqah.sql) --
      // independent of whether a partner was involved at all.
      const { error: sadaqahNewError } = await serviceClient.rpc('accrue_sadaqah', {
        dedupe_key_in: sadaqahDedupeKey('checkout', session.id),
        source_type_in: 'subscription_new',
        tenant_id_in: tenantId,
        livemode_in: event.livemode,
      });
      if (sadaqahNewError) throw sadaqahNewError;

      const { data: newSubTenant } = await serviceClient.from('tenants').select('name').eq('id', tenantId).maybeSingle();
      await notifyOwnerOfPaidOrder({
        tenantName: newSubTenant?.name ?? 'Unknown organisation',
        orderType: 'subscription_new',
        amountMinor: session.amount_total ?? 0,
        currency: session.currency ?? 'aed',
        customerEmail: session.customer_details?.email,
        customerPhone: session.customer_details?.phone,
        referralCode: newSubscriptionReferralCode,
      });

      break;
    }

    case 'invoice.paid': {
      const invoice = event.data.object as Stripe.Invoice;

      // The FIRST invoice of a new subscription is already handled above
      // (checkout.session.completed fires for it too, and that's where
      // sync_quota_to_plan/reward_referral/the first partner_order run) --
      // only a renewal invoice (billing_reason: 'subscription_cycle')
      // needs handling here, or a new subscription's commission/Sadaqah
      // would be double-counted.
      if (invoice.billing_reason !== 'subscription_cycle') break;

      const subscriptionRef = invoice.parent?.subscription_details?.subscription;
      const subscriptionId = typeof subscriptionRef === 'string' ? subscriptionRef : subscriptionRef?.id;
      if (!subscriptionId) return;

      const stripe = getStripeClient();
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const tenantId = subscription.metadata?.tenant_id;
      if (!tenantId) {
        throw new Error(`Subscription ${subscriptionId} is missing tenant_id metadata.`);
      }

      const partnerId = subscription.metadata?.partner_id;
      const renewalGrossMinor = invoice.subtotal ?? invoice.total;
      const renewalNetMinor = invoice.amount_paid;
      const renewalCurrency = invoice.currency.toUpperCase();
      let renewalReferralCode: string | null = null;
      let renewalCommissionMinor: number | null = null;
      if (partnerId) {
        const { error: partnerOrderError } = await serviceClient.rpc('record_partner_order', {
          partner_id_in: partnerId,
          tenant_id_in: tenantId,
          order_type_in: 'subscription_renewal',
          dedupe_key_in: partnerOrderDedupeKey('invoice', invoice.id ?? subscriptionId),
          gross_amount_minor_in: renewalGrossMinor,
          net_paid_amount_minor_in: renewalNetMinor,
          currency_in: renewalCurrency,
          commission_rate_in: PARTNER_COMMISSION_RATE_RENEWAL,
          stripe_invoice_id_in: invoice.id ?? null,
          stripe_subscription_id_in: subscriptionId,
          livemode_in: event.livemode,
        });
        if (partnerOrderError) throw partnerOrderError;
        renewalCommissionMinor = Math.round(renewalNetMinor * PARTNER_COMMISSION_RATE_RENEWAL);

        const { data: partnerRow } = await serviceClient
          .from('partners')
          .select('referral_code')
          .eq('id', partnerId)
          .maybeSingle();
        renewalReferralCode = partnerRow?.referral_code ?? null;
      }

      const { error: renewalLedgerError } = await serviceClient.from('platform_order_ledger').insert({
        tenant_id: tenantId,
        order_type: 'subscription_renewal',
        dedupe_key: partnerOrderDedupeKey('invoice', invoice.id ?? subscriptionId),
        gross_amount_minor: renewalGrossMinor,
        net_paid_amount_minor: renewalNetMinor,
        currency: renewalCurrency,
        partner_id: partnerId ?? null,
        commission_amount_minor: renewalCommissionMinor,
        livemode: event.livemode,
      });
      if (renewalLedgerError) throw renewalLedgerError;

      const { error: sadaqahRenewalError } = await serviceClient.rpc('accrue_sadaqah', {
        dedupe_key_in: sadaqahDedupeKey('invoice', invoice.id ?? subscriptionId),
        source_type_in: 'subscription_renewal',
        tenant_id_in: tenantId,
        livemode_in: event.livemode,
      });
      if (sadaqahRenewalError) throw sadaqahRenewalError;

      const { data: renewalTenant } = await serviceClient.from('tenants').select('name').eq('id', tenantId).maybeSingle();
      await notifyOwnerOfPaidOrder({
        tenantName: renewalTenant?.name ?? 'Unknown organisation',
        orderType: 'subscription_renewal',
        amountMinor: invoice.amount_paid,
        currency: invoice.currency,
        customerEmail: invoice.customer_email,
        referralCode: renewalReferralCode,
      });

      break;
    }

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription;
      const tenantId = subscription.metadata?.tenant_id;
      if (!tenantId) {
        throw new Error(`Subscription ${subscription.id} is missing tenant_id metadata.`);
      }

      const upsert = subscriptionFromStripe(subscription, tenantId);
      const { error } = await serviceClient.from('subscriptions').upsert(upsert, { onConflict: 'tenant_id' });
      if (error) throw error;
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice;
      const subscriptionRef = invoice.parent?.subscription_details?.subscription;
      const subscriptionId = typeof subscriptionRef === 'string' ? subscriptionRef : subscriptionRef?.id;
      if (!subscriptionId) return;

      const { error } = await serviceClient
        .from('subscriptions')
        .update({ status: 'past_due' })
        .eq('stripe_subscription_id', subscriptionId);
      if (error) throw error;
      break;
    }

    default:
      // Unhandled event types are expected (Stripe sends many); no-op.
      break;
  }
}
