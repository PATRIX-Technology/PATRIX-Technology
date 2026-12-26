'use client';

import { useState } from 'react';
import { updatePartnerPayoutDetailsAction } from '@/lib/actions/partner-dashboard';
import type { PartnerOrderRow, PartnerPayoutBatchRow, PartnerCustomerRow } from '@/lib/actions/partner-dashboard';
import type { PartnerContext } from '@/lib/domain/partner-session';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';

function formatMoney(minor: number, currency: string) {
  return `${currency} ${(minor / 100).toFixed(2)}`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function orderTypeLabel(type: PartnerOrderRow['order_type']) {
  switch (type) {
    case 'subscription_new':
      return 'New subscription';
    case 'subscription_renewal':
      return 'Renewal';
    case 'single_story':
      return 'Single Story';
  }
}

function payoutStatusTone(status: PartnerOrderRow['payout_status'] | PartnerPayoutBatchRow['status']) {
  if (status === 'paid' || status === 'confirmed') return 'success' as const;
  if (status === 'batched' || status === 'sent' || status === 'pending') return 'info' as const;
  return 'neutral' as const;
}

function subscriptionStatusTone(status: PartnerCustomerRow['subscription_status']) {
  if (status === 'active' || status === 'trialing') return 'success' as const;
  if (status === 'past_due' || status === 'incomplete') return 'warning' as const;
  if (status === 'canceled') return 'danger' as const;
  return 'neutral' as const;
}

export function PartnerDashboard({
  partner,
  orders,
  batches,
  customers,
}: {
  partner: PartnerContext;
  orders: PartnerOrderRow[];
  batches: PartnerPayoutBatchRow[];
  customers: PartnerCustomerRow[];
}) {
  const [displayName, setDisplayName] = useState(partner.displayName);
  const [payoutMethod, setPayoutMethod] = useState(partner.payoutMethod);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const totalUnbatchedByCurrency = orders
    .filter((o) => o.payout_status === 'unbatched')
    .reduce<Record<string, number>>((acc, o) => {
      acc[o.currency] = (acc[o.currency] ?? 0) + o.commission_amount_minor;
      return acc;
    }, {});

  async function handleSave() {
    setSaving(true);
    setSaveMessage(null);
    const result = await updatePartnerPayoutDetailsAction({ displayName, payoutMethod });
    setSaving(false);
    setSaveMessage(result.error ? result.error : 'Saved.');
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Your referral code</CardTitle>
            <p className="mt-1 font-mono text-2xl tracking-wide text-lagoon-700">{partner.referralCode}</p>
          </div>
          <Badge tone={partner.status === 'active' ? 'success' : 'warning'}>{partner.status}</Badge>
        </div>
        <p className="mt-3 text-sm text-ink-500">
          Share this code at checkout. Family/Family Plus subscribers who use it get 10% off their first
          billing period; you earn 12% commission on every new subscription or Single Story purchase, and
          6% on every renewal -- computed on the price actually paid after discount.
        </p>
        {Object.keys(totalUnbatchedByCurrency).length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3">
            {Object.entries(totalUnbatchedByCurrency).map(([currency, minor]) => (
              <Badge key={currency} tone="info">
                {formatMoney(minor, currency)} accruing
              </Badge>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Your customers ({customers.length})</CardTitle>
        {customers.length === 0 && <p className="mt-3 text-sm text-ink-500">No referred customers yet.</p>}
        {customers.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pe-4">Customer</th>
                  <th className="py-2 pe-4">Orders</th>
                  <th className="py-2 pe-4">Lifetime commission</th>
                  <th className="py-2 pe-4">Status</th>
                  <th className="py-2 pe-4">Next renewal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--color-border))]">
                {customers.map((c) => (
                  <tr key={c.customer_ref}>
                    <td className="py-3 pe-4 font-medium text-ink-800">{c.customer_ref}</td>
                    <td className="py-3 pe-4 text-ink-600">{c.order_count}</td>
                    <td className="py-3 pe-4 text-ink-700">{formatMoney(c.lifetime_commission_minor, c.currency)}</td>
                    <td className="py-3 pe-4">
                      {c.subscription_status ? (
                        <Badge tone={subscriptionStatusTone(c.subscription_status)}>
                          {c.subscription_status}
                          {c.cancel_at_period_end ? ' (cancelling)' : ''}
                        </Badge>
                      ) : (
                        <span className="text-ink-400">Single Story only</span>
                      )}
                    </td>
                    <td className="py-3 pe-4 text-ink-600">
                      {c.next_renewal_date ? formatDate(c.next_renewal_date) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Payout details</CardTitle>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TextField
            label="Display name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            disabled={saving}
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-ink-700" htmlFor="partnerPayoutMethod">
              Payout method
            </label>
            <select
              id="partnerPayoutMethod"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-ink-900"
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value as typeof payoutMethod)}
              disabled={saving}
            >
              <option value="wio_swift">Wio / SWIFT bank transfer</option>
              <option value="wise">Wise</option>
              <option value="payoneer">Payoneer</option>
            </select>
          </div>
        </div>
        {saveMessage && <p className="mt-3 text-sm text-ink-600">{saveMessage}</p>}
        <div className="mt-4">
          <Button onClick={handleSave} isLoading={saving} disabled={saving}>
            Save
          </Button>
        </div>
      </Card>

      <Card>
        <CardTitle>Payouts ({batches.length})</CardTitle>
        {batches.length === 0 && <p className="mt-3 text-sm text-ink-500">No payout batches yet.</p>}
        {batches.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pe-4">Period</th>
                  <th className="py-2 pe-4">Total</th>
                  <th className="py-2 pe-4">Status</th>
                  <th className="py-2 pe-4">Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--color-border))]">
                {batches.map((batch) => (
                  <tr key={batch.id}>
                    <td className="py-3 pe-4 text-ink-600">
                      {formatDate(batch.period_start)} – {formatDate(batch.period_end)}
                    </td>
                    <td className="py-3 pe-4 font-medium text-ink-800">
                      {formatMoney(batch.total_commission_minor, batch.currency)}
                    </td>
                    <td className="py-3 pe-4">
                      <Badge tone={payoutStatusTone(batch.status)}>{batch.status}</Badge>
                    </td>
                    <td className="py-3 pe-4 text-ink-600">{batch.paid_at ? formatDate(batch.paid_at) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Orders ({orders.length})</CardTitle>
        {orders.length === 0 && <p className="mt-3 text-sm text-ink-500">No referred orders yet.</p>}
        {orders.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pe-4">Date</th>
                  <th className="py-2 pe-4">Type</th>
                  <th className="py-2 pe-4">Net paid</th>
                  <th className="py-2 pe-4">Commission</th>
                  <th className="py-2 pe-4">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--color-border))]">
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="py-3 pe-4 text-ink-600">{formatDate(order.created_at)}</td>
                    <td className="py-3 pe-4 text-ink-700">{orderTypeLabel(order.order_type)}</td>
                    <td className="py-3 pe-4 text-ink-600">{formatMoney(order.net_paid_amount_minor, order.currency)}</td>
                    <td className="py-3 pe-4 font-medium text-ink-800">
                      {formatMoney(order.commission_amount_minor, order.currency)}{' '}
                      <span className="text-xs text-ink-400">({(order.commission_rate * 100).toFixed(0)}%)</span>
                    </td>
                    <td className="py-3 pe-4">
                      <Badge tone={payoutStatusTone(order.payout_status)}>{order.payout_status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
