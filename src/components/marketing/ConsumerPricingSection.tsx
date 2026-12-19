import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getFoundingMemberStatusAction } from '@/lib/actions/founding-member';
import { PlanPicker } from './PlanPicker';

/**
 * Server-side data fetch for the public consumer plan picker -- same
 * `plans` query shape as FoundingMemberCounter (USD rows only; PlanPicker
 * converts to AED itself) and the same public-safe discount-percent RPC,
 * kept in its own component so page.tsx doesn't need to become async.
 */
export async function ConsumerPricingSection({ locale }: { locale: string }) {
  const supabase = await createSupabaseServerClient();
  const { data: plans } = await supabase
    .from('plans')
    .select('key, name, price_annual_cents, price_monthly_cents, stories_per_month')
    .eq('audience', 'family')
    .eq('currency', 'USD')
    .eq('is_active', true)
    .order('price_annual_cents', { ascending: true });

  const status = await getFoundingMemberStatusAction();
  const discountPercent = 'error' in status ? 0 : status.discountPercent;

  return <PlanPicker plans={plans ?? []} discountPercent={discountPercent} locale={locale} />;
}
