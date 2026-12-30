'use server';

import { headers } from 'next/headers';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { enforceRateLimit, RateLimitExceededError } from '@/lib/rate-limit';
import { errorMessage } from '@/lib/errors';
import { notifyOwnerOfFoundingMemberClaim } from '@/lib/notifications/email';
import type { ActionResult } from './auth';

/** Best-effort caller IP for rate limiting -- Vercel/most proxies set
 * x-forwarded-for; falls back to a shared bucket if it's ever missing
 * (still better than no limit at all, just coarser). */
async function requestIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || 'unknown';
}

// Generous enough for a genuine visitor hitting the page a few times,
// tight enough to stop a script hammering the claim/waitlist endpoints
// from one address.
const CLAIM_RATE_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 };
const WAITLIST_RATE_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 };

export interface FoundingMemberStatus {
  cap: number;
  claimed: number;
  remaining: number;
  discountPercent: number;
  monthlyDiscountPercent: number;
  standardDiscountPercent: number;
  isOpen: boolean;
}

/**
 * Public-safe spots-remaining counter -- backed by the SECURITY DEFINER
 * get_founding_member_status() RPC (migration 0049), so it works for
 * signed-out visitors too and never exposes the underlying claims rows.
 */
interface FoundingMemberStatusRow {
  cap: number;
  claimed: number;
  remaining: number;
  discount_percent: number;
  monthly_discount_percent: number;
  standard_discount_percent: number;
  is_open: boolean;
}

export async function getFoundingMemberStatusAction(): Promise<FoundingMemberStatus | { error: string }> {
  const supabase = await createSupabaseServerClient();
  // Cast needed until supabase/types are regenerated against migration
  // 0049 -- get_founding_member_status() isn't in the generated Database
  // type yet, so .rpc() can't infer its return row on its own.
  const { data, error } = await supabase.rpc('get_founding_member_status').single<FoundingMemberStatusRow>();
  if (error || !data) return { error: error?.message ?? 'Could not load the Founding Member program status.' };

  return {
    cap: data.cap,
    claimed: data.claimed,
    remaining: data.remaining,
    discountPercent: data.discount_percent,
    monthlyDiscountPercent: data.monthly_discount_percent,
    standardDiscountPercent: data.standard_discount_percent,
    isOpen: data.is_open,
  };
}

export interface ClaimFoundingMemberResult extends ActionResult {
  claimed?: boolean;
}

/**
 * Claims the signed-in user's own tenant a Founding Member spot: 1 free
 * personalized story credit + the program's annual discount at checkout.
 * All the actual rules (family-only, one claim per tenant, cap, Google
 * OAuth or confirmed-email+WhatsApp verification) are enforced inside
 * claim_founding_member_spot() at the database level -- this action is
 * just the rate-limited entry point.
 */
export async function claimFoundingMemberSpotAction(whatsappNumber?: string): Promise<ClaimFoundingMemberResult> {
  try {
    await enforceRateLimit(`founding-member-claim:${await requestIp()}`, CLAIM_RATE_LIMIT.limit, CLAIM_RATE_LIMIT.windowMs);
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { error: error.message };
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Sign in first.' };

  const { error } = await supabase.rpc('claim_founding_member_spot', {
    target_tenant_id: context.tenantId,
    whatsapp_number_in: whatsappNumber?.trim() || null,
  });
  if (error) return { error: error.message };
  await notifyOwnerOfFoundingMemberClaim(context.tenantName);

  return { claimed: true };
}

export interface JoinWaitlistResult extends ActionResult {
  joined?: boolean;
}

/**
 * Zero-AI-cost fallback once the Founding Member cap is reached -- just
 * records a name, email, and optional WhatsApp number so the founder can
 * reach out at launch with the 40% discount. No story generation or
 * Gemini spend involved either way.
 */
export async function joinFoundingMemberWaitlistAction(
  name: string,
  email: string,
  whatsappNumber?: string,
): Promise<JoinWaitlistResult> {
  const trimmedName = name.trim();
  if (!trimmedName) return { error: 'Enter your name.' };
  const trimmedEmail = email.trim();
  if (!trimmedEmail || !trimmedEmail.includes('@')) return { error: 'Enter a valid email address.' };

  try {
    await enforceRateLimit(`founding-member-waitlist:${await requestIp()}`, WAITLIST_RATE_LIMIT.limit, WAITLIST_RATE_LIMIT.windowMs);
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { error: error.message };
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('founding_member_waitlist').insert({
    name: trimmedName,
    email: trimmedEmail,
    whatsapp_number: whatsappNumber?.trim() || null,
  });
  if (error) return { error: errorMessage(error) };

  return { joined: true };
}
