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

export default async function OwnerPlanInterestPage({ params }: { params: { locale: string } }) {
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

  const [{ data: leads }, { count: newSuggestionCount }] = await Promise.all([
    supabase
      .from('plan_interest_leads')
      .select('id, name, email, whatsapp_number, plan_key, billing_interval, currency, locale, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('story_template_suggestions').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ]);

  const rows = leads ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={newSuggestionCount ?? 0} />

      <Card>
        <CardTitle>Plan interest leads ({rows.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Signed-up families who picked an exact plan, billing interval, and currency on the dashboard
          Billing tab&apos;s pricing picker (PlanPicker.tsx, right after their free story) and asked to be
          contacted, since self-serve Stripe checkout for Family/Family Plus isn&apos;t live yet. Follow up
          by email or WhatsApp — many will also message you directly on WhatsApp with the same details.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Name</th>
                <th className="py-2 pe-4">Email</th>
                <th className="py-2 pe-4">WhatsApp</th>
                <th className="py-2 pe-4">Plan</th>
                <th className="py-2 pe-4">Billing</th>
                <th className="py-2 pe-4">Currency</th>
                <th className="py-2 pe-4">Locale</th>
                <th className="py-2 pe-4">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-3 pe-4 font-medium text-ink-800">{row.name}</td>
                  <td className="py-3 pe-4 text-ink-600">{row.email}</td>
                  <td className="py-3 pe-4 text-ink-600">{row.whatsapp_number ?? '—'}</td>
                  <td className="py-3 pe-4 capitalize text-ink-700">{row.plan_key.replace(/_/g, ' ')}</td>
                  <td className="py-3 pe-4">
                    <Badge tone={row.billing_interval === 'annual' ? 'success' : 'neutral'}>
                      {row.billing_interval === 'annual' ? 'Annual' : 'Monthly'}
                    </Badge>
                  </td>
                  <td className="py-3 pe-4 text-ink-600">{row.currency}</td>
                  <td className="py-3 pe-4 uppercase text-ink-600">{row.locale ?? '—'}</td>
                  <td className="py-3 pe-4 text-ink-600">{formatDateTime(row.created_at)}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-3 text-sm text-ink-500">
                    No plan interest submissions yet.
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
