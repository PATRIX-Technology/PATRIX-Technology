'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { enforceRateLimit, RateLimitExceededError } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/request-ip';
import type { ActionResult } from './auth';

export interface ConsentLookup {
  found: boolean;
  childFirstName?: string;
  organisationName?: string;
  status?: string;
  expiresAt?: string;
  requestsPhoto?: boolean;
  /** True only when this request's scope includes photo AND a
   * verification code was generated for it (migration 0053) — i.e.
   * whether the code step below must be completed before
   * respondToConsentAction will be accepted by the database. */
  otpRequired?: boolean;
  otpVerified?: boolean;
  /** e.g. "******34" — never the full number; see
   * get_consent_request_info in migration 0036. */
  parentPhoneMasked?: string;
}

/**
 * Consent tokens are 24 random bytes (~192 bits) — brute-forcing one is
 * computationally infeasible regardless of rate limiting. These limits
 * are defence-in-depth (per the product brief's "rate limiting where
 * appropriate"), not the primary protection, so they're generous enough
 * that a parent refreshing the page a few times never gets blocked.
 */
const CONSENT_LOOKUP_RATE_LIMIT = { limit: 30, windowMs: 5 * 60 * 1000 };
const CONSENT_RESPOND_RATE_LIMIT = { limit: 10, windowMs: 5 * 60 * 1000 };

/** Keyed by IP+token (a token is unique per consent request) — blunts
 * brute-forcing a 6-digit code against one request. */
const CONSENT_CODE_VERIFY_RATE_LIMIT = { limit: 10, windowMs: 10 * 60 * 1000 };

export async function getConsentInfo(token: string): Promise<ConsentLookup> {
  try {
    const ip = await getClientIp();
    await enforceRateLimit(
      `consent:lookup:${ip}`,
      CONSENT_LOOKUP_RATE_LIMIT.limit,
      CONSENT_LOOKUP_RATE_LIMIT.windowMs,
    );
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { found: false };
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('get_consent_request_info', { raw_token: token });
  if (error || !data || !data.found) return { found: false };
  return {
    found: true,
    childFirstName: data.child_first_name,
    organisationName: data.organisation_name,
    status: data.status,
    expiresAt: data.expires_at,
    requestsPhoto: Boolean(data.requests_photo),
    otpRequired: Boolean(data.otp_required),
    otpVerified: Boolean(data.otp_verified),
    parentPhoneMasked: data.parent_phone_masked ?? undefined,
  };
}

export interface VerifyConsentCodeResult extends ActionResult {
  success?: boolean;
}

/**
 * Checks the code the parent typed in against the hash stored at
 * request-creation time (see requestConsentAction in children.ts and
 * migration 0053), and marks the request verified on a match —
 * respondToConsentAction will be accepted by the database only after this
 * succeeds (see respond_to_consent). Replaces the old SMS-OTP round trip
 * (migration 0036) with no Supabase Auth phone session involved at all,
 * since the code never leaves our own database — staff already have it
 * from requestConsentAction's response, to relay to the parent themselves.
 */
export async function verifyConsentCodeAction(token: string, code: string): Promise<VerifyConsentCodeResult> {
  try {
    const ip = await getClientIp();
    await enforceRateLimit(
      `consent:code-verify:${ip}:${token}`,
      CONSENT_CODE_VERIFY_RATE_LIMIT.limit,
      CONSENT_CODE_VERIFY_RATE_LIMIT.windowMs,
    );
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { error: error.message };
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const { data: verified, error } = await supabase.rpc('verify_consent_code', {
    raw_token: token,
    code,
  });
  if (error) return { error: error.message };
  if (!verified) return { error: 'That code is incorrect or has expired.' };

  return { success: true };
}

export interface RespondToConsentResult extends ActionResult {
  success?: boolean;
}

export async function respondToConsentAction(
  token: string,
  decision: 'granted' | 'declined',
): Promise<RespondToConsentResult> {
  try {
    const ip = await getClientIp();
    await enforceRateLimit(
      `consent:respond:${ip}`,
      CONSENT_RESPOND_RATE_LIMIT.limit,
      CONSENT_RESPOND_RATE_LIMIT.windowMs,
    );
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { error: error.message };
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('respond_to_consent', { raw_token: token, decision });
  if (error) return { error: error.message };
  return { success: true };
}
