import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { getFoundingMemberStatusAction } from '@/lib/actions/founding-member';
import { Card, CardTitle } from '@/components/ui/Card';
import { BillingSection } from '@/components/dashboard/BillingSection';
import { PlanPicker } from '@/components/marketing/PlanPicker';
import { flags } from '@/lib/flags';

/** Moved out of Settings into its own dashboard tab per founder
 * feedback — see docs/DECISIONS.md "Billing moved out of Settings into
 * its own tab". Same nursery_owner-only gate Settings used ("owner" is
 * a historical name, not a claim about tenant type -- see
 * docs/DECISIONS.md "Phase 4: families are tenants" -- so this covers
 * a family account's holder too). A non-owner staff member navigating
 * here directly (the nav link is hidden from them, but a URL is still
 * a URL) is sent back to the dashboard rather than shown nothing.
 *
 * While FEATURE_BILLING is off, a family tenant sees the same pre-Stripe
 * PlanPicker that used to sit on the public home page (exact plan +
 * billing interval + currency, WhatsApp fast-path, and a lead saved to
 * plan_interest_leads -- visible to the founder in the Owner Portal) --
 * this is the dedicated post-sign-up tab for that flow now, so the home
 * page itself stays a friction-free free-story funnel. Nursery tenants,
 * which PlanPicker's consumer pricing doesn't model, keep the plain
 * "not available" message. */
export default async function BillingPage({ params }: { params: { locale: string } }) {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return null;
  if (context.role !== 'nursery_owner') {
    redirect(`/${params.locale}/dashboard`);
  }

  const t = await getTranslations('dashboard.billing');

  const [{ data: plans }, { data: subscription }] = await Promise.all([
    supabase
      .from('plans')
      .select('*')
      .eq('is_active', true)
      .eq('audience', context.tenantType)
      .order('price_monthly_cents'),
    supabase.from('subscriptions').select('*').eq('tenant_id', context.tenantId).maybeSingle(),
  ]);

  let planPickerPlans: Array<{
    key: string;
    name: string;
    price_annual_cents: number;
    price_monthly_cents: number;
    stories_per_month: number;
  }> = [];
  let discountPercent = 0;
  if (!flags.billing && context.tenantType === 'family') {
    const status = await getFoundingMemberStatusAction();
    discountPercent = 'error' in status ? 0 : status.discountPercent;
    const { data: familyPlans } = await supabase
      .from('plans')
      .select('key, name, price_annual_cents, price_monthly_cents, stories_per_month')
      .eq('audience', 'family')
      .eq('currency', 'USD')
      .eq('is_active', true)
      .order('price_annual_cents', { ascending: true });
    planPickerPlans = familyPlans ?? [];
  }

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl text-ink-900">{t('pageTitle')}</h1>
      <Card>
        <CardTitle>{t('cardTitle')}</CardTitle>
        {flags.billing ? (
          <div className="mt-4">
            <BillingSection plans={plans ?? []} subscription={subscription ?? null} />
          </div>
        ) : context.tenantType === 'family' ? (
          <div className="mt-4">
            <PlanPicker plans={planPickerPlans} discountPercent={discountPercent} locale={params.locale} />
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-500">{t('notAvailable')}</p>
        )}
      </Card>
    </div>
  );
}
