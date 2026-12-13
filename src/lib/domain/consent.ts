import { randomBytes, createHash } from 'node:crypto';
import { flags } from '@/lib/flags';

export interface ConsentScope {
  story: boolean;
  photo: boolean;
}

export const DEFAULT_CONSENT_SCOPE: ConsentScope = { story: true, photo: false };

/**
 * Generates a new, unguessable consent token and its stored hash. The raw
 * token goes into the link/QR code shown to the nursery; only the hash is
 * persisted (see consent_requests.token_hash), so a database leak alone
 * can never be used to forge or replay a consent decision.
 */
export function generateConsentToken(): { token: string; tokenHash: string } {
  const token = randomBytes(24).toString('base64url');
  return { token, tokenHash: hashConsentToken(token) };
}

export function hashConsentToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Generates a 6-digit verification code for a photo-scoped consent
 * request, and its stored hash. Replaces the old SMS-OTP step (migration
 * 0036) with something that needs no SMS provider at all: staff relay this
 * code to the parent themselves (over WhatsApp, alongside the link), and
 * the parent types it back in on the public consent page before they can
 * respond — see migration 0053 and docs/DECISIONS.md "Photo consent:
 * WhatsApp-relayed code replaces SMS OTP". Still a genuine out-of-band
 * check (a forwarded link/screenshot alone doesn't carry the code), just
 * without Twilio in the loop.
 */
export function generateConsentCode(): { code: string; codeHash: string } {
  // randomBytes(4) covers way more than 6 digits of entropy; % 1e6 keeps
  // it a plain 6-digit string parents can read over WhatsApp.
  const code = (randomBytes(4).readUInt32BE(0) % 1_000_000).toString().padStart(6, '0');
  return { code, codeHash: hashConsentCode(code) };
}

export function hashConsentCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

export function buildConsentUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/$/, '')}/${token}`;
}

/**
 * The photo-personalisation gate. ALL FIVE conditions in the product spec
 * must hold before photo consent can even be requested — this function is
 * the single place that decides that, so no UI path can accidentally
 * request or record photo consent while the feature is meant to be off.
 */
export interface PhotoGateInput {
  tenantOptedIntoPhoto: boolean;
  /**
   * Name is historical — see flags.ts's comment on
   * photoPersonalizationLegalReviewComplete. This records whether the
   * founder has signed off on launching without a licensed legal review,
   * not that one happened.
   */
  legalReviewCompleted: boolean;
}

export function isPhotoPersonalizationAllowed(input: PhotoGateInput): boolean {
  return flags.photoPersonalization && input.tenantOptedIntoPhoto && input.legalReviewCompleted;
}

export function buildConsentScope(input: PhotoGateInput & { requestPhoto: boolean }): ConsentScope {
  const photoAllowed = input.requestPhoto && isPhotoPersonalizationAllowed(input);
  return { story: true, photo: photoAllowed };
}
