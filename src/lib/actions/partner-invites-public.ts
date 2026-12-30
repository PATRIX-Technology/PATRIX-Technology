'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { enforceRateLimit, RateLimitExceededError } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/request-ip';
import { validatePassword } from '@/lib/domain/password';
import type { ActionResult } from './auth';

export interface PartnerInviteLookup {
  found: boolean;
  email?: string;
  desiredUsername?: string;
  referralCode?: string;
  status?: string;
}

/**
 * Invite tokens are 24 random bytes (~192 bits) -- brute-forcing one is
 * computationally infeasible regardless of rate limiting. These limits
 * are defence-in-depth, same reasoning as the staff invite link's.
 */
const INVITE_LOOKUP_RATE_LIMIT = { limit: 30, windowMs: 5 * 60 * 1000 };
const INVITE_ACCEPT_RATE_LIMIT = { limit: 10, windowMs: 5 * 60 * 1000 };

export async function getPartnerInviteInfo(token: string): Promise<PartnerInviteLookup> {
  try {
    const ip = await getClientIp();
    await enforceRateLimit(`partner-invite:lookup:${ip}`, INVITE_LOOKUP_RATE_LIMIT.limit, INVITE_LOOKUP_RATE_LIMIT.windowMs);
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { found: false };
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('get_partner_invite_info', { raw_token: token });
  if (error || !data || !data.found) return { found: false };
  return {
    found: true,
    email: data.email,
    desiredUsername: data.desired_username,
    referralCode: data.referral_code,
    status: data.status,
  };
}

export interface AcceptPartnerInviteResult extends ActionResult {
  emailConfirmationPending?: boolean;
}

/**
 * Runs auth.signUp for the invited email -- a brand-new, bare Supabase
 * Auth account, never through create_tenant/create_family_tenant, so
 * becoming a partner never creates a family/nursery tenant -- then (if
 * that produced an active session; it won't if the project requires
 * email confirmation) immediately calls accept_partner_invite to create
 * the partner record. If confirmation is required, the invited person
 * just needs to confirm and revisit this same link once signed in, same
 * tolerance acceptStaffInviteAction already has for this Supabase Auth
 * setting.
 */
export async function acceptPartnerInviteAction(
  locale: string,
  token: string,
  email: string,
  formData: FormData,
): Promise<AcceptPartnerInviteResult> {
  try {
    const ip = await getClientIp();
    await enforceRateLimit(`partner-invite:accept:${ip}`, INVITE_ACCEPT_RATE_LIMIT.limit, INVITE_ACCEPT_RATE_LIMIT.windowMs);
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { error: error.message };
    throw error;
  }

  const fullName = String(formData.get('fullName') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!fullName || !password) return { error: 'All fields are required.' };
  const passwordError = validatePassword(password);
  if (passwordError) return { error: passwordError };

  const supabase = await createSupabaseServerClient();
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({ email, password });
  if (signUpError) return { error: signUpError.message };

  if (!signUpData.session) {
    return { emailConfirmationPending: true };
  }

  const { data: partnerId, error: acceptError } = await supabase.rpc('accept_partner_invite', {
    raw_token: token,
    full_name: fullName,
  });
  if (acceptError) return { error: acceptError.message };
  if (!partnerId) return { error: 'Could not set up your Partner account. Please try again.' };

  return { redirectTo: `/${locale}/partner` };
}
