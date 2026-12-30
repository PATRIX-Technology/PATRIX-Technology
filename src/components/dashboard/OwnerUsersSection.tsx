import { createSupabaseServerClient } from '@/lib/supabase/server';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { GrantFamilyTenantControl } from '@/components/dashboard/GrantFamilyTenantControl';
import type { TenantType } from '@/types/database';

// get_platform_users() (0054) isn't in the generated Database type yet, so
// .rpc() can't infer its return rows on its own — same pattern as
// get_founding_member_status() in src/lib/actions/founding-member.ts.
type PlatformUserRow = {
  user_id: string;
  email: string | null;
  phone: string | null;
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

/**
 * The owner Users table, split into its own Family vs. Nursery tab (see
 * OwnerTabs) so each audience's registered accounts can be reviewed
 * separately. A user with no tenant yet (e.g. the platform owner's own
 * account, or an interrupted sign-up) doesn't match either audience and
 * so won't appear on either tab -- that's fine, it's not a real
 * customer of either type.
 */
export async function OwnerUsersSection({ audience }: { audience: TenantType }) {
  const supabase = await createSupabaseServerClient();
  const audienceLabel = audience === 'family' ? 'Family' : 'Nursery';

  const { data: usersData, error: usersError } = await supabase.rpc('get_platform_users');
  const allUsers = (usersData ?? []) as PlatformUserRow[];
  const users = allUsers.filter((user) => user.tenant_type === audience);

  // get_platform_users() returns one row per tenant_members row, so a
  // login with both a nursery and a family tenant already shows up
  // once per tab -- used below to only offer "grant a family tenant"
  // (see GrantFamilyTenantControl / 0104) to nursery logins that don't
  // already have one.
  const familyTenantUserIds = new Set(
    allUsers.filter((user) => user.tenant_type === 'family').map((user) => user.user_id),
  );
  const showGrantFamilyColumn = audience === 'nursery';

  return (
    <Card>
      <CardTitle>
        {audienceLabel} users ({users.length})
      </CardTitle>
      <p className="mt-2 text-sm text-ink-500">
        Every registered {audience} account, newest first — whether or not they&apos;ve claimed the Founding
        Member offer (family-only; see the &quot;Founding Spots&quot; tab for that). Refresh the page to pick up
        new sign-ups as they happen.
      </p>

      {usersError && <p className="mt-3 text-sm text-coral-600">Could not load users: {usersError.message}</p>}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[840px] text-sm">
          <thead>
            <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
              <th className="py-2 pe-4">Email</th>
              <th className="py-2 pe-4">Phone</th>
              <th className="py-2 pe-4">Signed up via</th>
              <th className="py-2 pe-4">Account</th>
              <th className="py-2 pe-4">Role</th>
              <th className="py-2 pe-4">Joined</th>
              {showGrantFamilyColumn && <th className="py-2 pe-4">Family account</th>}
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
                <td className="py-3 pe-4 text-ink-700">{user.phone ?? '—'}</td>
                <td className="py-3 pe-4">
                  <Badge tone={user.provider === 'google' ? 'info' : 'neutral'}>
                    {providerLabel(user.provider)}
                  </Badge>
                </td>
                <td className="py-3 pe-4">
                  <p className="text-ink-700">{user.tenant_name ?? '—'}</p>
                </td>
                <td className="py-3 pe-4 capitalize text-ink-600">{user.tenant_role ?? '—'}</td>
                <td className="py-3 pe-4 text-ink-600">{formatDateTime(user.created_at)}</td>
                {showGrantFamilyColumn && (
                  <td className="py-3 pe-4">
                    {familyTenantUserIds.has(user.user_id) ? (
                      <span className="text-xs text-ink-500">Already has one</span>
                    ) : (
                      <GrantFamilyTenantControl
                        userId={user.user_id}
                        suggestedName={user.tenant_name ? `${user.tenant_name} Family` : "Family"}
                      />
                    )}
                  </td>
                )}
              </tr>
            ))}
            {users.length === 0 && !usersError && (
              <tr>
                <td colSpan={showGrantFamilyColumn ? 7 : 6} className="py-3 text-sm text-ink-500">
                  No registered {audience} users yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
