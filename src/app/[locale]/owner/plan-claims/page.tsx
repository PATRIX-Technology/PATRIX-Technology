import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';
import { PlanClaimLaunchEmailControl } from '@/components/dashboard/PlanClaimLaunchEmailControl';
import { getPlanClaimLaunchEmailRecipientsAction } from '@/lib/actions/owner-plan-claims';

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default async function OwnerPlanClaimsPage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const supabase = await createSupabaseServerClient();

  const { data: userData } = await supabase.auth.getUser();
  const { data: profile } = userData.user
    ? await supabase
        .from('profiles')
        .select('is_platform_owner')
        .eq('id', userData.user.id)
        .maybeSingle()
    : { data: null };

  if (!userData.user || !profile?.is_platform_owner) {
    redirect(`/${params.locale}/dashboard`);
  }

  // Mandatory MFA gate — see docs/DECISIONS.md "Owner MFA is mandatory".
  // No owner-dashboard data is fetched or rendered below this check.
  const mfaGate = await getMfaStatus(supabase);
  if (mfaGate.status === 'needs_enrollment') {
    redirect(`/${params.locale}/owner/mfa-enroll`);
  }
  if (mfaGate.status === 'needs_challenge') {
    redirect(`/${params.locale}/owner/mfa-challenge`);
  }

  const [{ data: claims }, { count: newSuggestionCount }, launchEmailRecipients] = await Promise.all([
    supabase
      .from('plan_claims')
      .select(
        'id, tenant_id, plan_key, billing_interval, currency, discount_percent, claimed_at, tenants(name)',
      )
      .order('claimed_at', { ascending: false })
      .limit(200),
    supabase
      .from('story_template_suggestions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'new'),
    getPlanClaimLaunchEmailRecipientsAction(),
  ]);

  const launchEmailPendingCount =
    'recipients' in launchEmailRecipients
      ? launchEmailRecipients.recipients.filter((r) => !r.alreadySubscribed && !r.alreadySent).length
      : 0;
  const launchEmailAlreadySentCount =
    'recipients' in launchEmailRecipients
      ? launchEmailRecipients.recipients.filter((r) => r.alreadySent).length
      : 0;

  const rows = (claims ?? []) as unknown as Array<{
    id: string;
    tenant_id: string;
    plan_key: string;
    billing_interval: 'annual' | 'monthly';
    currency: string;
    discount_percent: number | null;
    claimed_at: string;
    tenants: { name: string } | { name: string }[] | null;
  }>;

  // plan_claims is tenant-scoped, not user-scoped, and tenant_members.user_id
  // references auth.users (not profiles) -- not a direct FK PostgREST can
  // embed -- so the tenant -> partner_code lookup is two plain queries,
  // same workaround as get_platform_users() (0054) needed for the same
  // reason, joined here in JS instead of a dedicated RPC for one extra column.
  const tenantIds = [...new Set(rows.map((row) => row.tenant_id))];
  const { data: members } = tenantIds.length
    ? await supabase.from('tenant_members').select('tenant_id, user_id').in('tenant_id', tenantIds)
    : { data: [] };
  const userIds = [...new Set((members ?? []).map((m) => m.user_id))];
  const { data: memberProfiles } = userIds.length
    ? await supabase.from('profiles').select('id, partner_code').in('id', userIds)
    : { data: [] };
  const partnerCodeByUserId = new Map((memberProfiles ?? []).map((p) => [p.id, p.partner_code]));
  const partnerCodeByTenantId = new Map<string, string | null>();
  for (const member of members ?? []) {
    const code = partnerCodeByUserId.get(member.user_id);
    if (code && !partnerCodeByTenantId.get(member.tenant_id)) {
      partnerCodeByTenantId.set(member.tenant_id, code);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={newSuggestionCount ?? 0} />

      <Card>
        <CardTitle>Plans chosen ({rows.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Signed-up families who tapped to claim a plan on their dashboard home (PlanClaimCard), one
          tap, no form, since self-serve Stripe checkout for Family/Family Plus isn&apos;t live yet.
          Follow up to complete onboarding — many will also message you directly on WhatsApp with
          the same details.
        </p>

        <PlanClaimLaunchEmailControl
          pendingCount={launchEmailPendingCount}
          alreadySentCount={launchEmailAlreadySentCount}
        />

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Account</th>
                <th className="py-2 pe-4">Plan</th>
                <th className="py-2 pe-4">Billing</th>
                <th className="py-2 pe-4">Currency</th>
                <th className="py-2 pe-4">Discount</th>
                <th className="py-2 pe-4">Partner code</th>
                <th className="py-2 pe-4">Claimed at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {rows.map((row) => {
                const tenant = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
                return (
                  <tr key={row.id}>
                    <td className="py-3 pe-4 font-medium text-ink-800">{tenant?.name ?? '—'}</td>
                    <td className="py-3 pe-4 capitalize text-ink-700">
                      {row.plan_key.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 pe-4">
                      <Badge tone={row.billing_interval === 'annual' ? 'success' : 'neutral'}>
                        {row.billing_interval === 'annual' ? 'Annual' : 'Monthly'}
                      </Badge>
                    </td>
                    <td className="py-3 pe-4 text-ink-600">{row.currency}</td>
                    <td className="py-3 pe-4 text-ink-600">
                      {row.discount_percent ? `${row.discount_percent}% off` : '—'}
                    </td>
                    <td className="py-3 pe-4">
                      {partnerCodeByTenantId.get(row.tenant_id) ? (
                        <Badge tone="info">{partnerCodeByTenantId.get(row.tenant_id)}</Badge>
                      ) : (
                        <span className="text-ink-400">—</span>
                      )}
                    </td>
                    <td className="py-3 pe-4 text-ink-600">{formatDateTime(row.claimed_at)}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-3 text-sm text-ink-500">
                    No plan claims yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
