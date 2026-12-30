import { createSupabaseServerClient } from '@/lib/supabase/server';
import { Card, CardTitle } from '@/components/ui/Card';
import { TenantSubscriptionControl } from '@/components/dashboard/TenantSubscriptionControl';
import { FoundingMemberProgramControl } from '@/components/dashboard/FoundingMemberProgramControl';
import type { SubscriptionStatus, TenantType } from '@/types/database';

function formatPrice(cents: number, currency: string) {
  return `${(cents / 100).toFixed(0)} ${currency}`;
}

/**
 * The owner Subscriptions table, split into its own Family vs. Nursery
 * tab (see OwnerTabs) so each audience's actual plans, billing status,
 * trials, and discounts can be managed without the two tenant types
 * blending together in one combined table. The Founding Member program
 * config (cap/discount) only applies to family accounts, so it's shown
 * only on the family variant -- see src/app/[locale]/owner/subscriptions/
 * family/page.tsx and .../nursery/page.tsx, which both render this with
 * a different `audience`.
 */
export async function OwnerSubscriptionsSection({ audience }: { audience: TenantType }) {
  const supabase = await createSupabaseServerClient();
  const audienceLabel = audience === 'family' ? 'Family' : 'Nursery';

  const [
    { data: tenants },
    { data: plans },
    { data: foundingCoupon },
    { data: foundingMemberProgram },
    { count: foundingMemberReserved },
    { count: foundingMemberCreated },
  ] = await Promise.all([
    supabase
      .from('tenants')
      .select(
        `id, name, tenant_type, status, created_at, founding_partner_discount, special_discount_percent,
         subscriptions(plan_id, status, current_period_end, cancel_at_period_end, trial_story_used, stripe_customer_id),
         quotas(stories_included_this_period, stories_used_this_period, period_end)`,
      )
      .eq('tenant_type', audience)
      .order('created_at', { ascending: false }),
    supabase
      .from('plans')
      .select('id, key, name, price_monthly_cents, price_annual_cents, currency, stories_per_month, audience, is_active')
      .order('price_monthly_cents', { ascending: true }),
    // Read live, rather than hardcoding 50 here, so this display never
    // drifts from what checkout actually applies if the rate ever changes.
    supabase.from('coupons').select('percent_off').eq('code', 'FOUNDING10').maybeSingle(),
    audience === 'family'
      ? supabase
          .from('founding_member_program')
          .select('cap, discount_percent, monthly_discount_percent, standard_discount_percent')
          .eq('id', true)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    audience === 'family'
      ? supabase.from('founding_member_claims').select('tenant_id', { count: 'exact', head: true })
      : Promise.resolve({ count: null }),
    // story_created_at (migration 0058), not raw claim rows, is what the
    // public 20-spot cap actually counts -- see get_founding_member_status().
    audience === 'family'
      ? supabase
          .from('founding_member_claims')
          .select('tenant_id', { count: 'exact', head: true })
          .not('story_created_at', 'is', null)
      : Promise.resolve({ count: null }),
  ]);
  const foundingPartnerPercentOff = foundingCoupon?.percent_off ?? 0;

  return (
    <Card>
      <CardTitle>
        {audienceLabel} subscriptions ({(tenants ?? []).length})
      </CardTitle>
      <p className="mt-2 text-sm text-ink-500">
        Every {audience} tenant&apos;s plan, billing status, trial, and discount, all in one place. Changing the
        plan or status here takes effect immediately and resets their quota to the new plan&apos;s full
        allowance — the same thing a real Stripe checkout does, for tenants who don&apos;t have one yet.
        {audience === 'nursery' &&
          ' Check "Founding Partner" to grant up to 10 nurseries the launch discount automatically at their own checkout — see '}
        {audience === 'nursery' && <code>docs/en/pricing.md</code>}
        {audience === 'nursery' && ' for the mechanics.'}
      </p>

      {audience === 'family' && (
        <FoundingMemberProgramControl
          cap={foundingMemberProgram?.cap ?? 20}
          created={foundingMemberCreated ?? 0}
          reserved={foundingMemberReserved ?? 0}
          discountPercent={foundingMemberProgram?.discount_percent ?? 40}
          monthlyDiscountPercent={foundingMemberProgram?.monthly_discount_percent ?? 10}
          standardDiscountPercent={foundingMemberProgram?.standard_discount_percent ?? 10}
        />
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
              <th className="py-2 pe-4">Tenant</th>
              <th className="py-2 pe-4">Founding Partner</th>
              <th className="py-2 pe-4">Plan</th>
              <th className="py-2 pe-4">Usage this period</th>
              <th className="py-2 pe-4">Renews / ends</th>
              <th className="py-2 pe-4">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[rgb(var(--color-border))]">
            {(tenants ?? []).map((tenant) => {
              const subscription = (
                Array.isArray(tenant.subscriptions) ? tenant.subscriptions[0] : tenant.subscriptions
              ) as {
                plan_id: string | null;
                status: SubscriptionStatus;
                current_period_end: string | null;
                cancel_at_period_end: boolean;
                trial_story_used: boolean;
                stripe_customer_id: string | null;
              } | null;
              const quota = (Array.isArray(tenant.quotas) ? tenant.quotas[0] : tenant.quotas) as {
                stories_included_this_period: number;
                stories_used_this_period: number;
                period_end: string;
              } | null;
              const planOptions = (plans ?? [])
                .filter((p) => p.audience === (tenant.tenant_type as TenantType) && p.is_active)
                .map((p) => ({
                  id: p.id,
                  name: p.name,
                  label: `${p.name} — ${formatPrice(p.price_monthly_cents, p.currency)}/mo`,
                  priceMonthlyCents: p.price_monthly_cents,
                  priceAnnualCents: p.price_annual_cents,
                  currency: p.currency,
                }));

              return (
                <tr key={tenant.id} className="align-top">
                  <td className="py-3 pe-4">
                    <p className="font-medium text-ink-800">{tenant.name}</p>
                    <p className="text-xs text-ink-500 capitalize">{tenant.tenant_type} account</p>
                    {subscription?.stripe_customer_id && (
                      <p className="mt-1 text-xs text-ink-400">Stripe: {subscription.stripe_customer_id}</p>
                    )}
                  </td>
                  {subscription && planOptions.length > 0 ? (
                    <TenantSubscriptionControl
                      tenantId={tenant.id}
                      planId={subscription.plan_id}
                      status={subscription.status}
                      cancelAtPeriodEnd={subscription.cancel_at_period_end}
                      storiesUsed={quota?.stories_used_this_period ?? 0}
                      storiesIncluded={quota?.stories_included_this_period ?? 0}
                      periodEnd={subscription.current_period_end}
                      planOptions={planOptions}
                      foundingPartnerDiscount={tenant.founding_partner_discount}
                      foundingPartnerPercentOff={foundingPartnerPercentOff}
                      specialDiscountPercent={tenant.special_discount_percent}
                    />
                  ) : (
                    <td className="py-3 pe-4 text-xs text-ink-400" colSpan={5}>
                      No matching plans
                    </td>
                  )}
                </tr>
              );
            })}
            {(tenants ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="py-3 text-sm text-ink-500">
                  No {audience} tenants yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
