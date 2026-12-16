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

export default async function OwnerFoundingMembersPage({ params }: { params: { locale: string } }) {
  const supabase = await createSupabaseServerClient();

  const { data: userData } = await supabase.auth.getUser();
  const { data: profile } = userData.user
    ? await supabase.from('profiles').select('is_platform_owner').eq('id', userData.user.id).maybeSingle()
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
      .select('tenant_id, whatsapp_number, verification_method, claimed_at, tenants(name, created_at)')
      .order('claimed_at', { ascending: false }),
    supabase.from('story_template_suggestions').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ]);

  const rows = (claims ?? []) as unknown as Array<{
    tenant_id: string;
    whatsapp_number: string | null;
    verification_method: 'google_oauth' | 'email_whatsapp';
    claimed_at: string;
    tenants: { name: string; created_at: string } | { name: string; created_at: string }[] | null;
  }>;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={newSuggestionCount ?? 0} />

      <Card>
        <CardTitle>Founding Members — claimed ({rows.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Everyone who has actually claimed a Founding Member spot (not just signed up). Claiming is an explicit
          action the user takes from their dashboard — see <code>claim_founding_member_spot</code> — so a plain
          sign-up on its own never appears here. Google sign-in skips the WhatsApp-verification step; everyone
          else verifies with a confirmed email + WhatsApp number.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Tenant</th>
                <th className="py-2 pe-4">Verified via</th>
                <th className="py-2 pe-4">WhatsApp number</th>
                <th className="py-2 pe-4">Claimed at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {rows.map((row) => {
                const tenant = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
                return (
                  <tr key={row.tenant_id}>
                    <td className="py-3 pe-4 font-medium text-ink-800">{tenant?.name ?? row.tenant_id}</td>
                    <td className="py-3 pe-4">
                      <Badge tone={row.verification_method === 'google_oauth' ? 'info' : 'neutral'}>
                        {row.verification_method === 'google_oauth' ? 'Google sign-in' : 'Email + WhatsApp'}
                      </Badge>
                    </td>
                    <td className="py-3 pe-4 text-ink-600">{row.whatsapp_number ?? '—'}</td>
                    <td className="py-3 pe-4 text-ink-600">{formatDateTime(row.claimed_at)}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-3 text-sm text-ink-500">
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
