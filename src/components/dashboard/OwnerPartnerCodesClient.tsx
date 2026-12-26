'use client';

import { useState } from 'react';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import type { PartnerRow } from '@/lib/actions/owner-partners';

export type PartnerCodeRow = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  partner_code: string;
  partner_code_applied_at: string;
  signed_up_at: string;
  tenant_id: string | null;
  tenant_name: string | null;
  tenant_type: 'family' | 'nursery' | null;
  subscription_status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'incomplete' | null;
  billing_interval: 'monthly' | 'annual' | null;
  plan_name: string | null;
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function statusTone(status: PartnerCodeRow['subscription_status']) {
  if (status === 'active' || status === 'trialing') return 'success' as const;
  if (status === 'past_due') return 'warning' as const;
  if (status === 'canceled' || status === 'incomplete') return 'danger' as const;
  return 'neutral' as const;
}

export function OwnerPartnerCodesClient({ rows, partners }: { rows: PartnerCodeRow[]; partners: PartnerRow[] }) {
  const [partnerFilter, setPartnerFilter] = useState<string>('all');

  const grouped = new Map<string, PartnerCodeRow[]>();
  for (const row of rows) {
    const existing = grouped.get(row.partner_code);
    if (existing) existing.push(row);
    else grouped.set(row.partner_code, [row]);
  }
  let codes = [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  if (partnerFilter !== 'all') {
    const partner = partners.find((p) => p.id === partnerFilter);
    codes = codes.filter(([code]) => partner && code.toLowerCase() === partner.referral_code.toLowerCase());
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Partner code tracking ({codes.length})</CardTitle>
        <select
          aria-label="Filter by partner"
          className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-sm text-ink-900"
          value={partnerFilter}
          onChange={(e) => setPartnerFilter(e.target.value)}
        >
          <option value="all">All codes</option>
          {partners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.display_name} (@{p.username}) -- {p.referral_code}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-2 text-sm text-ink-500">
        Every signup that entered a partner/referral code, grouped by code. Codes are free text a user typed in
        themselves -- not validated against a known list, so the partner filter matches a registered partner&apos;s
        referral code exactly; anything else only shows under &quot;All codes&quot;.
      </p>

      {codes.length === 0 && <p className="mt-4 text-sm text-ink-500">No partner codes recorded yet.</p>}

      <div className="mt-4 space-y-6">
        {codes.map(([code, users]) => {
          const paid = users.filter((u) => u.subscription_status === 'active' || u.subscription_status === 'trialing');
          const monthly = paid.filter((u) => u.billing_interval === 'monthly').length;
          const annual = paid.filter((u) => u.billing_interval === 'annual').length;

          return (
            <div key={code}>
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="font-display text-lg text-ink-900">{code}</h3>
                <Badge tone="info">{users.length} signups</Badge>
                <Badge tone="success">{paid.length} active/trialing</Badge>
                <span className="text-xs text-ink-500">
                  {monthly} monthly &middot; {annual} annual
                </span>
              </div>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                      <th className="py-2 pe-4">Email / name</th>
                      <th className="py-2 pe-4">Signed up</th>
                      <th className="py-2 pe-4">Account</th>
                      <th className="py-2 pe-4">Subscription</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgb(var(--color-border))]">
                    {users.map((user) => (
                      <tr key={user.user_id}>
                        <td className="py-3 pe-4">
                          <p className="font-medium text-ink-800">{user.email ?? '—'}</p>
                          {user.full_name && <p className="text-xs text-ink-500">{user.full_name}</p>}
                        </td>
                        <td className="py-3 pe-4 text-ink-600">{formatDate(user.signed_up_at)}</td>
                        <td className="py-3 pe-4 text-ink-600">
                          {user.tenant_name ?? '—'}
                          {user.tenant_type && <span className="ms-1 capitalize text-ink-400">({user.tenant_type})</span>}
                        </td>
                        <td className="py-3 pe-4">
                          {user.subscription_status ? (
                            <Badge tone={statusTone(user.subscription_status)}>
                              {user.subscription_status}
                              {user.billing_interval ? ` · ${user.billing_interval}` : ''}
                            </Badge>
                          ) : (
                            <span className="text-ink-400">No subscription</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
