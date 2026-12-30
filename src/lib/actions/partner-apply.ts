'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getClientIp } from '@/lib/request-ip';
import { enforceRateLimit, RateLimitExceededError } from '@/lib/rate-limit';
import { errorMessage } from '@/lib/errors';
import { notifyOwnerOfNewPartnerApplication } from '@/lib/notifications/email';
import type { ActionResult } from './auth';

// Generous enough for a genuine applicant retrying a typo, tight enough
// to stop a script from flooding the owner's review queue. Keyed by IP,
// same pattern as founding-member.ts's claim/waitlist rate limits.
const PARTNER_APPLY_RATE_LIMIT = { limit: 5, windowMs: 60 * 60 * 1000 };

/** Bump whenever /partner/terms changes materially -- each accepted
 * application records the version shown at the time, same convention
 * as LEGAL_TERMS_VERSION in src/lib/domain/legal.ts. Not exported --
 * a 'use server' file may only export async functions, and nothing
 * else needs this constant. */
const PARTNER_TERMS_VERSION = '2026-12-28';

export interface SubmitPartnerApplicationInput {
  email: string;
  fullName: string;
  desiredUsername: string;
  /** Advisory only -- see desired_referral_code's column comment
   * (0090_partner_application_desired_code.sql). Never becomes the real
   * referral code by itself; the owner still types the final code into
   * the Approve input (pre-filled with this value) in the Partners tab. */
  desiredReferralCode?: string;
  pitch?: string;
  payoutMethod?: 'wio_swift';
  agreedToTerms: boolean;
}

export interface SubmitPartnerApplicationResult extends ActionResult {
  submitted?: boolean;
}

/**
 * Public self-registration entry point for /partner/apply -- grants
 * nothing by itself. Every submission lands in partner_applications as
 * 'pending' (see 0063_partner_portal.sql); only the platform owner's
 * approve_partner_application() RPC ever creates the matching active
 * `partners` row and referral code.
 */
export async function submitPartnerApplicationAction(
  input: SubmitPartnerApplicationInput,
): Promise<SubmitPartnerApplicationResult> {
  const email = input.email.trim();
  const fullName = input.fullName.trim();
  const desiredUsername = input.desiredUsername.trim().toLowerCase();

  if (!email || !email.includes('@')) return { error: 'Enter a valid email address.' };
  if (!fullName) return { error: 'Enter your full name.' };
  if (!/^[a-z0-9_-]{3,32}$/.test(desiredUsername)) {
    return { error: 'Choose a username of 3-32 characters: letters, numbers, - and _ only.' };
  }
  const desiredReferralCode = input.desiredReferralCode?.trim().toUpperCase() || null;
  if (desiredReferralCode && !/^[A-Z0-9]{3,20}$/.test(desiredReferralCode)) {
    return { error: 'A desired referral code must be 3-20 letters and numbers only.' };
  }
  // Server-side re-check -- the checkbox's `required` attribute alone is
  // only a client-side nicety a direct call to this action can skip.
  if (!input.agreedToTerms) return { error: 'You must agree to the Ownly Partner Terms to apply.' };

  try {
    await enforceRateLimit(
      `partner-apply:${await getClientIp()}`,
      PARTNER_APPLY_RATE_LIMIT.limit,
      PARTNER_APPLY_RATE_LIMIT.windowMs,
    );
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { error: error.message };
    throw error;
  }

  const supabase = await createSupabaseServerClient();

  // partners.username and partners.referral_code are both unique (0063)
  // -- tell the applicant now, not weeks later as an opaque error when
  // the owner clicks Approve (and for username specifically, there's no
  // field at approval time to fix a collision with at all). See
  // 0103_partner_apply_availability_checks.sql.
  const { data: usernameAvailable, error: usernameCheckError } = await supabase.rpc(
    'partner_username_available',
    { username_in: desiredUsername },
  );
  if (usernameCheckError) return { error: errorMessage(usernameCheckError) };
  if (!usernameAvailable) {
    return { error: 'That username is already taken by another partner -- please choose a different one.' };
  }
  if (desiredReferralCode) {
    const { data: codeAvailable, error: codeCheckError } = await supabase.rpc('partner_referral_code_available', {
      code_in: desiredReferralCode,
    });
    if (codeCheckError) return { error: errorMessage(codeCheckError) };
    if (!codeAvailable) {
      return { error: 'That referral code is already in use by another partner -- please choose a different one.' };
    }
  }

  const { error } = await supabase.from('partner_applications').insert({
    email,
    full_name: fullName,
    desired_username: desiredUsername,
    desired_referral_code: desiredReferralCode,
    pitch: input.pitch?.trim() || null,
    payout_method: input.payoutMethod ?? null,
    terms_accepted_at: new Date().toISOString(),
    terms_version: PARTNER_TERMS_VERSION,
  });
  if (error) return { error: errorMessage(error) };

  // Best-effort -- the application is already saved above; a failed
  // notification is never a reason to tell the applicant their submission
  // didn't go through.
  await notifyOwnerOfNewPartnerApplication({
    fullName,
    email,
    desiredUsername,
    desiredReferralCode,
    pitch: input.pitch?.trim() || null,
  });

  return { submitted: true };
}
