import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';

// get_platform_users() (0054) isn't in the generated Database type yet, so
// .rpc() can't infer its return rows on its own — same pattern as
// get_founding_member_status() in src/lib/actions/founding-member.ts.
type PlatformUserRow = {
  user_id: string;
  email: string | null;
  created_at: string;
  provider: 'google' | 'phone' | 'email' | string;
  tenant_id: string | null;
  tenant_name: string | null;
  tenant_type: 'family' | 'nursery' | null;
  tenant_role: string | null;
  is_platform_owner: boolean;
};

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function providerLabel(provider: string) {
  if (provider === 'google') return 'Google';
  if (provider === 'phone') return 'Phone';
  return 'Email';
}

export default async function OwnerUsersPage({ params }: { params: { locale: string } }) {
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

  const [{ data: usersData, error: usersError }, { count: newSuggestionCount }] = await Promise.all([
    supabase.rpc('get_platform_users'),
    supabase.from('story_template_suggestions').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ]);
  const users = (usersData ?? []) as PlatformUserRow[];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={newSuggestionCount ?? 0} />

      <Card>
        <CardTitle>Registered users ({users.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Everyone who has signed up, newest first — this is every registered account, whether or not they&apos;ve
          claimed the Founding Member offer (see the &quot;Founding Members&quot; tab for that). Refresh the page
          to pick up new sign-ups as they happen.
        </p>

        {usersError && <p className="mt-3 text-sm text-coral-600">Could not load users: {usersError.message}</p>}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[840px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Email</th>
                <th className="py-2 pe-4">Signed up via</th>
                <th className="py-2 pe-4">Account</th>
                <th className="py-2 pe-4">Role</th>
                <th className="py-2 pe-4">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {users.map((user) => (
                <tr key={user.user_id}>
                  <td className="py-3 pe-4 font-medium text-ink-800">
                    {user.email ?? '—'}
                    {user.is_platform_owner && (
                      <Badge tone="warning" className="ms-2">
                        Owner
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 pe-4">
                    <Badge tone={user.provider === 'google' ? 'info' : 'neutral'}>
                      {providerLabel(user.provider)}
                    </Badge>
                  </td>
                  <td className="py-3 pe-4">
                    <p className="text-ink-700">{user.tenant_name ?? '—'}</p>
                    {user.tenant_type && <p className="text-xs capitalize text-ink-400">{user.tenant_type}</p>}
                  </td>
                  <td className="py-3 pe-4 capitalize text-ink-600">{user.tenant_role ?? '—'}</td>
                  <td className="py-3 pe-4 text-ink-600">{formatDateTime(user.created_at)}</td>
                </tr>
              ))}
              {users.length === 0 && !usersError && (
                <tr>
                  <td colSpan={5} className="py-3 text-sm text-ink-500">
                    No registered users yet.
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
