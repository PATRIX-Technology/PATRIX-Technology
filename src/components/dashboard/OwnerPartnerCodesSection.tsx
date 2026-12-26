import { createSupabaseServerClient } from '@/lib/supabase/server';
import { listPartnersAction } from '@/lib/actions/owner-partners';
import { OwnerPartnerCodesClient, type PartnerCodeRow } from './OwnerPartnerCodesClient';

/**
 * Lightweight influencer/partner attribution -- no referral links, no
 * Partner Portal, no payout math (see docs/DECISIONS.md and
 * supabase/migrations/0060). Just who signed up under which plain-text
 * code, and whether they went on to pay. get_partner_code_signups()
 * (0060) isn't in the generated Database type yet, so .rpc() can't
 * infer its return rows on its own -- same pattern as get_platform_users()
 * in OwnerUsersSection. Grouping, the partner filter, and the paid
 * monthly/annual breakdown all happen client-side in OwnerPartnerCodesClient.
 */
export async function OwnerPartnerCodesSection() {
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, partnersResult] = await Promise.all([
    supabase.rpc('get_partner_code_signups'),
    listPartnersAction(),
  ]);
  const rows = (data ?? []) as PartnerCodeRow[];
  const partners = 'partners' in partnersResult ? partnersResult.partners : [];

  if (error) {
    return <p className="mt-3 text-sm text-coral-600">Could not load partner codes: {error.message}</p>;
  }

  return <OwnerPartnerCodesClient rows={rows} partners={partners} />;
}
