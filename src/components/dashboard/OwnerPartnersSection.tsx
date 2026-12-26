'use client';

import { useState, useTransition } from 'react';
import {
  listPartnerApplicationsAction,
  approvePartnerApplicationAction,
  rejectPartnerApplicationAction,
  listPartnersAction,
  setPartnerStatusAction,
  listUnbatchedPartnerOrderSummaryAction,
  listAllPartnerOrdersAction,
  createPartnerPayoutBatchAction,
  listAllPartnerPayoutBatchesAction,
  confirmPartnerPayoutBatchAction,
  type PartnerApplicationRow,
  type PartnerRow,
  type UnbatchedPartnerOrderSummaryRow,
  type PartnerOrderAdminDetailRow,
  type AllPartnerPayoutBatchRow,
} from '@/lib/actions/owner-partners';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';

function formatMoney(minor: number, currency: string) {
  return `${currency} ${(minor / 100).toFixed(2)}`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Owner-only admin UI for the Partner Program: review/approve/reject
 * applications, pause/reactivate partners, and batch + confirm payouts.
 * Every write here goes through a SECURITY DEFINER RPC that re-checks
 * is_platform_owner() itself (see 0063_partner_portal.sql) -- this
 * component's own access is gated by the /owner/partners PAGE's
 * redirect, same convention as every other owner section.
 */
function payoutDetailsSummary(p: PartnerRow): string {
  const d = p.payout_details;
  if (p.payout_method === 'wio_swift') {
    const parts = [d.accountHolderName, d.bankName, d.swiftBic, d.ibanLast4 ? `IBAN ...${d.ibanLast4}` : null].filter(
      Boolean,
    );
    return parts.length > 0 ? parts.join(' · ') : 'No bank details on file yet';
  }
  return d.email ? d.email : 'No account on file yet';
}

function orderTypeLabel(type: PartnerOrderAdminDetailRow['order_type']) {
  switch (type) {
    case 'subscription_new':
      return 'New subscription';
    case 'subscription_renewal':
      return 'Renewal';
    case 'single_story':
      return 'Single Story';
  }
}

export function OwnerPartnersSection({
  initialApplications,
  initialPartners,
  initialUnbatchedSummary,
  initialOrders,
  initialBatches,
}: {
  initialApplications: PartnerApplicationRow[];
  initialPartners: PartnerRow[];
  initialUnbatchedSummary: UnbatchedPartnerOrderSummaryRow[];
  initialOrders: PartnerOrderAdminDetailRow[];
  initialBatches: AllPartnerPayoutBatchRow[];
}) {
  const [applications, setApplications] = useState(initialApplications);
  const [partners, setPartners] = useState(initialPartners);
  const [unbatchedSummary, setUnbatchedSummary] = useState(initialUnbatchedSummary);
  const [orders, setOrders] = useState(initialOrders);
  const [batches, setBatches] = useState(initialBatches);
  const [referralCodeDrafts, setReferralCodeDrafts] = useState<Record<string, string>>({});
  const [confirmDrafts, setConfirmDrafts] = useState<Record<string, { reference: string; fee: string }>>({});
  const [isPending, startTransition] = useTransition();
  const showToast = useToast();

  async function refreshAll() {
    const [apps, parts, summary, allOrders, allBatches] = await Promise.all([
      listPartnerApplicationsAction(),
      listPartnersAction(),
      listUnbatchedPartnerOrderSummaryAction(),
      listAllPartnerOrdersAction(),
      listAllPartnerPayoutBatchesAction(),
    ]);
    if ('applications' in apps) setApplications(apps.applications);
    if ('partners' in parts) setPartners(parts.partners);
    if ('summary' in summary) setUnbatchedSummary(summary.summary);
    if ('orders' in allOrders) setOrders(allOrders.orders);
    if ('batches' in allBatches) setBatches(allBatches.batches);
  }

  function handleApprove(applicationId: string) {
    const code = referralCodeDrafts[applicationId]?.trim();
    if (!code) {
      showToast({ title: 'Enter a referral code before approving.', tone: 'error' });
      return;
    }
    startTransition(async () => {
      const result = await approvePartnerApplicationAction(applicationId, code);
      if (result.error) {
        showToast({ title: "Couldn't approve application", description: result.error, tone: 'error' });
        return;
      }
      showToast({ title: `Approved -- referral code ${code.toUpperCase()} is now active.`, tone: 'success' });
      await refreshAll();
    });
  }

  function handleReject(applicationId: string) {
    startTransition(async () => {
      const result = await rejectPartnerApplicationAction(applicationId);
      if (result.error) {
        showToast({ title: "Couldn't reject application", description: result.error, tone: 'error' });
        return;
      }
      showToast({ title: 'Application rejected.', tone: 'success' });
      await refreshAll();
    });
  }

  function handleSetStatus(partnerId: string, status: 'active' | 'paused') {
    startTransition(async () => {
      const result = await setPartnerStatusAction(partnerId, status);
      if (result.error) {
        showToast({ title: "Couldn't update partner status", description: result.error, tone: 'error' });
        return;
      }
      showToast({ title: `Partner ${status}.`, tone: 'success' });
      await refreshAll();
    });
  }

  function handleCreateBatch(partnerId: string, currency: string) {
    startTransition(async () => {
      const result = await createPartnerPayoutBatchAction(partnerId, currency);
      if (result.error) {
        showToast({ title: "Can't create payout batch", description: result.error, tone: 'error' });
        return;
      }
      showToast({ title: 'Payout batch created.', tone: 'success' });
      await refreshAll();
    });
  }

  function handleConfirmBatch(batchId: string) {
    const draft = confirmDrafts[batchId];
    if (!draft?.reference) {
      showToast({ title: 'Enter a transfer reference before confirming.', tone: 'error' });
      return;
    }
    startTransition(async () => {
      const result = await confirmPartnerPayoutBatchAction(batchId, draft.reference, Math.round(Number(draft.fee || '0') * 100));
      if (result.error) {
        showToast({ title: "Couldn't confirm payout batch", description: result.error, tone: 'error' });
        return;
      }
      showToast({ title: 'Payout batch confirmed as paid.', tone: 'success' });
      await refreshAll();
    });
  }

  const pendingApplications = applications.filter((a) => a.status === 'pending');
  const reviewedApplications = applications.filter((a) => a.status !== 'pending');

  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>Pending applications ({pendingApplications.length})</CardTitle>
        {pendingApplications.length === 0 && <p className="mt-3 text-sm text-ink-500">No applications waiting.</p>}
        <div className="mt-4 space-y-4">
          {pendingApplications.map((app) => (
            <div key={app.id} className="rounded-lg border border-[rgb(var(--color-border))] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-ink-800">
                    {app.full_name} <span className="text-ink-400">· {app.email}</span>
                  </p>
                  <p className="text-xs text-ink-500">
                    wants username <span className="font-mono">{app.desired_username}</span> · applied{' '}
                    {formatDate(app.created_at)}
                    {app.payout_method ? ` · prefers ${app.payout_method}` : ''}
                  </p>
                  {app.pitch && <p className="mt-1 text-sm text-ink-600">{app.pitch}</p>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <TextField
                  label="Referral code to issue"
                  placeholder={app.desired_username.toUpperCase()}
                  value={referralCodeDrafts[app.id] ?? ''}
                  onChange={(e) => setReferralCodeDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))}
                  disabled={isPending}
                />
                <Button onClick={() => handleApprove(app.id)} disabled={isPending} size="sm">
                  Approve
                </Button>
                <Button onClick={() => handleReject(app.id)} variant="danger" disabled={isPending} size="sm">
                  Reject
                </Button>
              </div>
            </div>
          ))}
        </div>

        {reviewedApplications.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-ink-500">
              Reviewed applications ({reviewedApplications.length})
            </summary>
            <ul className="mt-2 divide-y divide-[rgb(var(--color-border))]">
              {reviewedApplications.map((app) => (
                <li key={app.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-ink-700">
                    {app.full_name} ({app.email})
                  </span>
                  <Badge tone={app.status === 'approved' ? 'success' : 'danger'}>{app.status}</Badge>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card>
        <CardTitle>Partners ({partners.length})</CardTitle>
        {partners.length === 0 && <p className="mt-3 text-sm text-ink-500">No approved partners yet.</p>}
        {partners.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pe-4">Partner</th>
                  <th className="py-2 pe-4">Referral code</th>
                  <th className="py-2 pe-4">Pay out via</th>
                  <th className="py-2 pe-4">Status</th>
                  <th className="py-2 pe-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--color-border))]">
                {partners.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 pe-4 text-ink-800">
                      {p.display_name} <span className="text-ink-400">@{p.username}</span>
                    </td>
                    <td className="py-3 pe-4 font-mono text-ink-700">{p.referral_code}</td>
                    <td className="py-3 pe-4 text-ink-600">
                      <span className="text-xs uppercase tracking-wide text-ink-400">{p.payout_method}</span>
                      <br />
                      {payoutDetailsSummary(p)}
                    </td>
                    <td className="py-3 pe-4">
                      <Badge tone={p.status === 'active' ? 'success' : 'warning'}>{p.status}</Badge>
                    </td>
                    <td className="py-3 pe-4">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isPending}
                        onClick={() => handleSetStatus(p.id, p.status === 'active' ? 'paused' : 'active')}
                      >
                        {p.status === 'active' ? 'Pause' : 'Reactivate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Referred orders ({orders.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Every order placed through a partner&apos;s referral code -- an actual paid subscription or Single
          Story purchase, not just a signup. A partner&apos;s own dashboard shows the same orders without the
          customer column, since partners are never told who they referred.
        </p>
        {orders.length === 0 && <p className="mt-3 text-sm text-ink-500">No referred orders yet.</p>}
        {orders.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pe-4">Date</th>
                  <th className="py-2 pe-4">Partner</th>
                  <th className="py-2 pe-4">Code used</th>
                  <th className="py-2 pe-4">Customer</th>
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
                    <td className="py-3 pe-4 text-ink-700">
                      {partners.find((p) => p.id === order.partner_id)?.username ?? order.partner_id}
                    </td>
                    <td className="py-3 pe-4 font-mono text-ink-700">
                      {partners.find((p) => p.id === order.partner_id)?.referral_code ?? '—'}
                    </td>
                    <td className="py-3 pe-4 text-ink-700">{order.tenant_name ?? '—'}</td>
                    <td className="py-3 pe-4 text-ink-600">{orderTypeLabel(order.order_type)}</td>
                    <td className="py-3 pe-4 text-ink-600">
                      {formatMoney(order.net_paid_amount_minor, order.currency)}
                    </td>
                    <td className="py-3 pe-4 font-medium text-ink-800">
                      {formatMoney(order.commission_amount_minor, order.currency)}{' '}
                      <span className="text-xs text-ink-400">({(order.commission_rate * 100).toFixed(0)}%)</span>
                    </td>
                    <td className="py-3 pe-4">
                      <Badge
                        tone={
                          order.payout_status === 'paid'
                            ? 'success'
                            : order.payout_status === 'batched'
                              ? 'info'
                              : 'neutral'
                        }
                      >
                        {order.payout_status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Unbatched commission ({unbatchedSummary.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Orders past the hold period clear automatically when you create a batch -- creating one too early
          (or below the minimum payout threshold) is rejected by the database, not silently ignored.
        </p>
        {unbatchedSummary.length === 0 && <p className="mt-3 text-sm text-ink-500">Nothing accruing right now.</p>}
        {unbatchedSummary.length > 0 && (
          <div className="mt-4 space-y-2">
            {unbatchedSummary.map((row) => (
              <div
                key={`${row.partner_id}:${row.currency}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[rgb(var(--color-border))] p-3"
              >
                <span className="text-sm text-ink-700">
                  <span className="font-medium">
                    {partners.find((p) => p.id === row.partner_id)?.username ?? row.partner_id}
                  </span>{' '}
                  · {row.unbatched_order_count} orders ·{' '}
                  {formatMoney(row.unbatched_commission_minor, row.currency)} · oldest {formatDate(row.oldest_unbatched_at)}
                </span>
                <Button
                  size="sm"
                  disabled={isPending}
                  onClick={() => handleCreateBatch(row.partner_id, row.currency)}
                >
                  Create payout batch
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Payout batches ({batches.length})</CardTitle>
        {batches.length === 0 && <p className="mt-3 text-sm text-ink-500">No payout batches yet.</p>}
        <div className="mt-4 space-y-3">
          {batches.map((batch) => (
            <div key={batch.id} className="rounded-lg border border-[rgb(var(--color-border))] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-ink-700">
                  <span className="font-medium">{batch.partner_username}</span> ·{' '}
                  {formatMoney(batch.total_commission_minor, batch.currency)} · {formatDate(batch.period_start)}–
                  {formatDate(batch.period_end)}
                </span>
                <Badge tone={batch.status === 'confirmed' ? 'success' : 'info'}>{batch.status}</Badge>
              </div>
              {batch.status !== 'confirmed' && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <TextField
                    label="Transfer reference"
                    value={confirmDrafts[batch.id]?.reference ?? ''}
                    onChange={(e) =>
                      setConfirmDrafts((prev) => ({
                        ...prev,
                        [batch.id]: { reference: e.target.value, fee: prev[batch.id]?.fee ?? '' },
                      }))
                    }
                    disabled={isPending}
                  />
                  <TextField
                    label="Transfer fee"
                    type="number"
                    step="0.01"
                    value={confirmDrafts[batch.id]?.fee ?? ''}
                    onChange={(e) =>
                      setConfirmDrafts((prev) => ({
                        ...prev,
                        [batch.id]: { reference: prev[batch.id]?.reference ?? '', fee: e.target.value },
                      }))
                    }
                    disabled={isPending}
                  />
                  <Button size="sm" disabled={isPending} onClick={() => handleConfirmBatch(batch.id)}>
                    Mark paid
                  </Button>
                </div>
              )}
              {batch.transfer_reference && (
                <p className="mt-2 text-xs text-ink-500">Ref: {batch.transfer_reference}</p>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
