'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';

export type OfferType = 'founding_phase' | 'partner_post_founding';

export interface OfferCountdown {
  startedAt: string;
  expiresAt: string;
  claimedAt: string | null;
}

interface OfferCountdownRow {
  started_at: string;
  expires_at: string;
  claimed_at: string | null;
}

/**
 * First-write-wins: starts the signed-in tenant's real 24h countdown for
 * this offer the first time it would be shown, or returns the existing
 * one unchanged if it's already running -- see start_offer_countdown()
 * (migration 0115). Never resettable from the client.
 */
export async function startOfferCountdownAction(offerType: OfferType): Promise<OfferCountdown | null> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context || context.tenantType !== 'family') return null;

  const { data, error } = await supabase
    .rpc('start_offer_countdown', { target_tenant_id: context.tenantId, offer_type_in: offerType })
    .single<OfferCountdownRow>();
  if (error || !data) return null;

  return { startedAt: data.started_at, expiresAt: data.expires_at, claimedAt: data.claimed_at };
}
