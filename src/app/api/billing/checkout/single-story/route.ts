import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { getStripeClient, selectStripePriceId } from '@/lib/billing/stripe';
import { flags } from '@/lib/flags';

export const runtime = 'nodejs';

/**
 * Starts a Stripe Checkout session (mode: 'payment', one-off) for a
 * single flat-fee Single Story purchase -- never discounted under any
 * coupon/referral/founding rule, per the locked pricing instruction.
 * Grants exactly 1 extra story credit on success (see the webhook's
 * single_story branch), through the same quotas-increment mechanic
 * claim_founding_member_spot already uses for its free story grant.
 *
 * Family-tenant only, same scope as the dashboard's PlanClaimCard that
 * currently shows this as a WhatsApp-only CTA -- see docs/DECISIONS.md
 * "Single Story stays WhatsApp-only until Phase 2's real checkout".
 */
export async function POST(request: Request) {
  if (!flags.billing) {
    return NextResponse.json({ error: 'Billing is not enabled on this deployment yet.' }, { status: 501 });
  }

  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }
  if (context.role !== 'nursery_owner') {
    return NextResponse.json({ error: 'Only the account owner can purchase a story.' }, { status: 403 });
  }
  if (context.tenantType !== 'family') {
    return NextResponse.json({ error: 'Single Story is only available on a family account.' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  // See the same fix's comment in ../route.ts -- context.partnerCode
  // (the session's own saved code) is the real source of truth, not a
  // client-supplied referralCode nothing actually sends.
  const referralCode =
    context.partnerCode ?? (typeof body.referralCode === 'string' ? body.referralCode.trim() : undefined);
  const locale = body.locale === 'ar' ? 'ar' : 'en';

  const { data: pricing } = await supabase
    .from('single_story_pricing')
    .select('price_minor, currency, stripe_price_id, stripe_price_id_live, is_active')
    .eq('id', true)
    .maybeSingle();
  const priceId = pricing ? selectStripePriceId(pricing.stripe_price_id, pricing.stripe_price_id_live) : null;
  if (!pricing?.is_active || !priceId) {
    return NextResponse.json({ error: 'Single Story purchases are not configured yet.' }, { status: 409 });
  }

  // Attribution only -- Single Story never discounts, so a bad/inactive
  // code is just a silent no-op, same as the subscription checkout route.
  let partnerId: string | undefined;
  if (referralCode) {
    const { data: referralLookup } = await supabase.rpc('resolve_partner_referral_code', { code: referralCode });
    partnerId = referralLookup?.partner_id ?? undefined;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const stripe = getStripeClient();

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{ price: priceId, quantity: 1 }],
    client_reference_id: context.tenantId,
    metadata: {
      tenant_id: context.tenantId,
      purchase_type: 'single_story',
      ...(partnerId ? { partner_id: partnerId } : {}),
    },
    success_url: `${appUrl}/${locale}/dashboard?singleStory=success`,
    cancel_url: `${appUrl}/${locale}/dashboard?singleStory=cancelled`,
  });

  return NextResponse.json({ url: session.url });
}
