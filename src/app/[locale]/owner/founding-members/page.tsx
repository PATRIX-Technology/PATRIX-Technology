import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';
import { FoundingMemberLaunchEmailControl } from '@/components/dashboard/FoundingMemberLaunchEmailControl';

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default async function OwnerFoundingMembersPage(props: {
  params: Promise<{ locale: string }>;
}) {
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

  const [{ data: claims }, { count: newSuggestionCount }, { data: launchEmailRows }] = await Promise.all([
    supabase
      .from('founding_member_claims')
      .select(
        'tenant_id, whatsapp_number, verification_method, claimed_at, story_created_at, tenants(name, created_at)',
      )
      .order('claimed_at', { ascending: false }),
    supabase
      .from('story_template_suggestions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'new'),
    supabase.rpc('get_founding_member_launch_email_recipients'),
  ]);

  const launchEmailRecipients = (launchEmailRows ?? []) as Array<{
    already_subscribed: boolean;
    already_sent: boolean;
  }>;
  const launchEmailPendingCount = launchEmailRecipients.filter(
    (row) => !row.already_subscribed && !row.already_sent,
  ).length;
  const launchEmailAlreadySentCount = launchEmailRecipients.filter((row) => row.already_sent).length;

  const rows = (claims ?? []) as unknown as Array<{
    tenant_id: string;
    whatsapp_number: string | null;
    verification_method: 'google_oauth' | 'email_whatsapp';
    claimed_at: string;
    story_created_at: string | null;
    tenants: { name: string; created_at: string } | { name: string; created_at: string }[] | null;
  }>;
  // The public 20-spot cap counts story_created_at, not claimed_at (see
  // migration 0058) -- a claim only "checks" a spot once the free story
  // is actually created, so this is the number that matches what the
  // public counter shows, not rows.length. Nothing below touches
  // get_founding_member_status() or claim_founding_member_spot() -- the
  // public landing-page counter keeps counting exactly this.
  const createdCount = rows.filter((row) => row.story_created_at).length;

  // founding_member_claims is tenant-scoped, not user-scoped, and
  // tenant_members.user_id references auth.users (not profiles) -- not a
  // direct FK PostgREST can embed -- so the tenant -> partner_code lookup
  // is two plain queries, same workaround as get_platform_users() (0054)
  // needed for the same reason, joined here in JS instead of a dedicated
  // RPC for one extra column.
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

  // Which plan (if any) each claim's tenant actually converted to --
  // same plain-queries-joined-in-JS approach as the partner_code lookup
  // above, rather than a new migration/RPC: subscriptions/plans are
  // already owner-readable under existing RLS (0004: subscriptions_tenant_select,
  // plans_public_select both allow is_platform_owner()).
  const { data: subs } = tenantIds.length
    ? await supabase
        .from('subscriptions')
        .select('tenant_id, status, plan_id, current_period_start, current_period_end')
        .in('tenant_id', tenantIds)
    : { data: [] };
  const planIds = [...new Set((subs ?? []).map((s) => s.plan_id).filter((id): id is string => Boolean(id)))];
  const { data: plans } = planIds.length
    ? await supabase.from('plans').select('id, name').in('id', planIds)
    : { data: [] };
  const planNameById = new Map((plans ?? []).map((p) => [p.id, p.name]));
  const subscriptionByTenantId = new Map((subs ?? []).map((s) => [s.tenant_id, s]));

  // Same >60-day heuristic get_partner_code_signups() (0060) uses --
  // subscriptions never recorded which Stripe price (monthly vs. annual)
  // was purchased, only the resulting period dates.
  function billingIntervalFor(sub: { current_period_start: string | null; current_period_end: string | null } | undefined) {
    if (!sub?.current_period_start || !sub?.current_period_end) return null;
    const days =
      (new Date(sub.current_period_end).getTime() - new Date(sub.current_period_start).getTime()) / 86_400_000;
    return days > 60 ? 'annual' : 'monthly';
  }

  // Three funnel stages per founder request: registered (claimed a spot
  // but hasn't used the free-story credit yet) -> created their free
  // story but hasn't converted to a paid subscription -> converted
  // (story created AND an active paid subscription, which plan shown).
  // "Claimed"/"claim" in the founder's own words means the paid
  // subscription here, not founding_member_claims' row-level "claim" --
  // this is purely a reporting split of the same claim rows above, no
  // new status or migration involved.
  const registeredOnly = rows.filter((row) => !row.story_created_at);
  const converted = rows.filter(
    (row) => row.story_created_at && subscriptionByTenantId.get(row.tenant_id)?.status === 'active',
  );
  const storyNoSubscription = rows.filter(
    (row) => row.story_created_at && subscriptionByTenantId.get(row.tenant_id)?.status !== 'active',
  );

  function tenantName(row: (typeof rows)[number]) {
    const tenant = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
    return tenant?.name ?? row.tenant_id;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={newSuggestionCount ?? 0} />

      <Card>
        <CardTitle>
          Founding spots — {createdCount} story created ({rows.length} claimed)
        </CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Who created their free Founding Member story — that&apos;s what &quot;Story created&quot;
          checks off below, and the only thing that counts against the public 20-spot cap (see{' '}
          <code>migration 0058</code>): it&apos;s deducted the moment the free story is created,
          whether or not that tenant ever goes on to subscribe. The three sections below split
          the same claim rows by funnel stage. Google sign-in skips the WhatsApp-verification
          step; everyone else verifies with a confirmed email + WhatsApp number.
        </p>
        <FoundingMemberLaunchEmailControl
          pendingCount={launchEmailPendingCount}
          alreadySentCount={launchEmailAlreadySentCount}
        />
      </Card>

      <Card>
        <CardTitle>Registered only — {registeredOnly.length}</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Claimed a Founding Member spot but haven&apos;t created their free story yet — doesn&apos;t
          count against the public 20-spot cap until they do.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Tenant</th>
                <th className="py-2 pe-4">Verified via</th>
                <th className="py-2 pe-4">WhatsApp number</th>
                <th className="py-2 pe-4">Partner code</th>
                <th className="py-2 pe-4">Claimed at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {registeredOnly.map((row) => (
                <tr key={row.tenant_id}>
                  <td className="py-3 pe-4 font-medium text-ink-800">{tenantName(row)}</td>
                  <td className="py-3 pe-4">
                    <Badge tone={row.verification_method === 'google_oauth' ? 'info' : 'neutral'}>
                      {row.verification_method === 'google_oauth' ? 'Google sign-in' : 'Email + WhatsApp'}
                    </Badge>
                  </td>
                  <td className="py-3 pe-4 text-ink-600">{row.whatsapp_number ?? '—'}</td>
                  <td className="py-3 pe-4">
                    {partnerCodeByTenantId.get(row.tenant_id) ? (
                      <Badge tone="info">{partnerCodeByTenantId.get(row.tenant_id)}</Badge>
                    ) : (
                      <span className="text-ink-400">—</span>
                    )}
                  </td>
                  <td className="py-3 pe-4 text-ink-600">{formatDateTime(row.claimed_at)}</td>
                </tr>
              ))}
              {registeredOnly.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-3 text-sm text-ink-500">
                    No one is just sitting on a claimed spot right now.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardTitle>Created free story, not subscribed — {storyNoSubscription.length}</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Used their free story credit, but have no active paid subscription (yet).
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Tenant</th>
                <th className="py-2 pe-4">Story created</th>
                <th className="py-2 pe-4">Verified via</th>
                <th className="py-2 pe-4">Partner code</th>
                <th className="py-2 pe-4">Claimed at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {storyNoSubscription.map((row) => (
                <tr key={row.tenant_id}>
                  <td className="py-3 pe-4 font-medium text-ink-800">{tenantName(row)}</td>
                  <td className="py-3 pe-4 text-ink-600">{formatDateTime(row.story_created_at!)}</td>
                  <td className="py-3 pe-4">
                    <Badge tone={row.verification_method === 'google_oauth' ? 'info' : 'neutral'}>
                      {row.verification_method === 'google_oauth' ? 'Google sign-in' : 'Email + WhatsApp'}
                    </Badge>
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
              ))}
              {storyNoSubscription.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-3 text-sm text-ink-500">
                    No one has created their free story without also subscribing.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardTitle>Converted to a paid subscription — {converted.length}</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Created their free story and have an active paid subscription — which plan is shown
          below. Billing interval is inferred from the subscription&apos;s period length (same
          heuristic as the partner-codes report), since Stripe price id isn&apos;t stored directly.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[840px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Tenant</th>
                <th className="py-2 pe-4">Plan</th>
                <th className="py-2 pe-4">Story created</th>
                <th className="py-2 pe-4">Partner code</th>
                <th className="py-2 pe-4">Claimed at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {converted.map((row) => {
                const sub = subscriptionByTenantId.get(row.tenant_id);
                const planName = sub?.plan_id ? planNameById.get(sub.plan_id) : null;
                const interval = billingIntervalFor(sub);
                return (
                  <tr key={row.tenant_id}>
                    <td className="py-3 pe-4 font-medium text-ink-800">{tenantName(row)}</td>
                    <td className="py-3 pe-4">
                      <Badge tone="success">
                        {planName ?? 'Unknown plan'}
                        {interval ? ` (${interval})` : ''}
                      </Badge>
                    </td>
                    <td className="py-3 pe-4 text-ink-600">{formatDateTime(row.story_created_at!)}</td>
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
              {converted.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-3 text-sm text-ink-500">
                    No Founding Member has converted to a paid subscription yet.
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
