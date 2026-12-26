import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';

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

  const [{ data: claims }, { count: newSuggestionCount }] = await Promise.all([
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
  ]);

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
  // public counter shows, not rows.length.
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
          <code>migration 0058</code>). Claiming (see <code>claim_founding_member_spot</code>)
          reserves a spot but doesn&apos;t use it until the story is actually created — so a tenant
          can show up here as claimed but still pending. Google sign-in skips the
          WhatsApp-verification step; everyone else verifies with a confirmed email + WhatsApp
          number.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[840px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Tenant</th>
                <th className="py-2 pe-4">Story created</th>
                <th className="py-2 pe-4">Verified via</th>
                <th className="py-2 pe-4">WhatsApp number</th>
                <th className="py-2 pe-4">Partner code</th>
                <th className="py-2 pe-4">Claimed at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {rows.map((row) => {
                const tenant = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
                return (
                  <tr key={row.tenant_id}>
                    <td className="py-3 pe-4 font-medium text-ink-800">
                      {tenant?.name ?? row.tenant_id}
                    </td>
                    <td className="py-3 pe-4">
                      <Badge tone={row.story_created_at ? 'success' : 'warning'}>
                        {row.story_created_at
                          ? `Yes — ${formatDateTime(row.story_created_at)}`
                          : 'Pending'}
                      </Badge>
                    </td>
                    <td className="py-3 pe-4">
                      <Badge tone={row.verification_method === 'google_oauth' ? 'info' : 'neutral'}>
                        {row.verification_method === 'google_oauth'
                          ? 'Google sign-in'
                          : 'Email + WhatsApp'}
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
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-3 text-sm text-ink-500">
                    No one has claimed a Founding Member spot yet.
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
