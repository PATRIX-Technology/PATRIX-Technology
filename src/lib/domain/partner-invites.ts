import { randomBytes, createHash } from 'node:crypto';

/**
 * Generates a new, unguessable partner invite token and its stored hash.
 * The raw token goes into the shareable link; only the hash is persisted
 * (see partner_invites.token_hash) -- same trust model as
 * src/lib/domain/staff-invites.ts's generateStaffInviteToken.
 */
export function generatePartnerInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(24).toString('base64url');
  return { token, tokenHash: hashPartnerInviteToken(token) };
}

export function hashPartnerInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function buildPartnerInviteUrl(baseUrl: string, locale: string, token: string): string {
  return `${baseUrl.replace(/\/$/, '')}/${locale}/partner/accept/${token}`;
}
