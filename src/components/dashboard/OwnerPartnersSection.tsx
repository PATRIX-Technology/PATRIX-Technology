'use client';

import { useState, useTransition } from 'react';
import {
  listPartnerApplicationsAction,
  approvePartnerApplicationAction,
  rejectPartnerApplicationAction,
  listPartnersAction,
  setPartnerStatusAction,
  listAllPartnerOrdersAction,
  createPartnerPayoutBatchAction,
  listAllPartnerPayoutBatchesAction,
  confirmPartnerPayoutBatchAction,
  recordManualPartnerOrderAction,
  type PartnerApplicationRow,
  type PartnerRow,
  type PartnerOrderAdminDetailRow,
  type AllPartnerPayoutBatchRow,
  type NurseryTenantOption,
} from '@/lib/actions/owner-partners';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { Modal } from '@/components/ui/Modal';
import { AED_PER_USD } from '@/lib/domain/partner-commission';

function formatMoney(minor: number, currency: string) {
  return `${currency} ${(minor / 100).toFixed(2)}`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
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
    const parts = [
      d.accountHolderName,
      d.bankName,
      d.swiftBic,
      d.iban ? `IBAN ${d.iban}` : null,
      d.localRoutingCode ? `Local routing ${d.localRoutingCode}` : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' · ') : 'No bank details on file yet';
  }
  return d.email ? d.email : 'No account on file yet';
}

/** Plain-HTML horizontal magnitude bar -- one accent hue, length encodes
 * the value, the label/count are always shown as text so identity/value
 * never depend on color alone. Counts are currency-agnostic by design,
 * so this never needs to compare amounts across currencies. */
function MagnitudeBar({ label, count, max }: { label: string; count: number; max: number }) {
  const widthPercent = max > 0 ? Math.max((count / max) * 100, count > 0 ? 4 : 0) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="w-32 shrink-0 text-sm text-ink-600">{label}</span>
      <div className="h-5 flex-1 overflow-hidden rounded-full bg-ink-100">
        <div className="h-full rounded-full bg-lagoon-600" style={{ width: `${widthPercent}%` }} />
      </div>
      <span className="w-8 shrink-0 text-end text-sm font-medium text-ink-800">{count}</span>
    </div>
  );
}

/** First instant of the current UTC calendar month -- mirrors the
 * "fully completed calendar month" cutoff create_partner_payout_batch
 * (0070) uses, so the owner sees the same split client-side before
 * ever clicking the button. */
function startOfCurrentMonthUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

interface PartnerOrderGroup {
  partner_id: string;
  by_currency: Record<string, { count: number; commission_minor: number }>;
  oldest_at: string;
}

/** Groups a list of orders by partner, with a by-currency breakdown --
 * a payout batch combines every currency into one total (0070), so the
 * owner needs to see all of a partner's currencies together. */
function groupOrdersByPartner(list: PartnerOrderAdminDetailRow[]): PartnerOrderGroup[] {
  const map = new Map<string, PartnerOrderGroup>();
  for (const o of list) {
    const existing = map.get(o.partner_id);
    if (existing) {
      const entry = existing.by_currency[o.currency] ?? { count: 0, commission_minor: 0 };
      entry.count += 1;
      entry.commission_minor += o.commission_amount_minor;
      existing.by_currency[o.currency] = entry;
      if (o.created_at < existing.oldest_at) existing.oldest_at = o.created_at;
    } else {
      map.set(o.partner_id, {
        partner_id: o.partner_id,
        by_currency: { [o.currency]: { count: 1, commission_minor: o.commission_amount_minor } },
        oldest_at: o.created_at,
      });
    }
  }
  return [...map.values()].sort((a, b) => a.oldest_at.localeCompare(b.oldest_at));
}

/** Combines a payable group's per-currency commission into one AED
 * total at the fixed peg -- same rule create_partner_payout_batch
 * (0070) and the owner's minimum-payout threshold both use, so this
 * mirrors whether the RPC would actually accept a batch for this group. */
function combineToAedMinor(byCurrency: PartnerOrderGroup['by_currency']): number {
  let total = 0;
  for (const [currency, v] of Object.entries(byCurrency)) {
    total += currency === 'USD' ? v.commission_minor * AED_PER_USD : v.commission_minor;
  }
  return Math.round(total);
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
  initialOrders,
  initialBatches,
  minPayoutAedMinor,
  initialNurseryTenants,
}: {
  initialApplications: PartnerApplicationRow[];
  initialPartners: PartnerRow[];
  initialOrders: PartnerOrderAdminDetailRow[];
  initialBatches: AllPartnerPayoutBatchRow[];
  minPayoutAedMinor: number;
  initialNurseryTenants: NurseryTenantOption[];
}) {
  const [applications, setApplications] = useState(initialApplications);
  const [partners, setPartners] = useState(initialPartners);
  const [orders, setOrders] = useState(initialOrders);
  const [batches, setBatches] = useState(initialBatches);
  const [nurseryTenants] = useState(initialNurseryTenants);
  const [referralCodeDrafts, setReferralCodeDrafts] = useState<Record<string, string>>({});
  const [payoutCurrencyDrafts, setPayoutCurrencyDrafts] = useState<Record<string, 'AED' | 'USD'>>({});
  const [confirmDrafts, setConfirmDrafts] = useState<Record<string, { reference: string; fee: string }>>({});
  const [orderPartnerFilter, setOrderPartnerFilter] = useState<string>('all');
  const [isPending, startTransition] = useTransition();
  const showToast = useToast();
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const selectedPartner = partners.find((p) => p.id === selectedPartnerId) ?? null;

  const [manualOrderPartnerId, setManualOrderPartnerId] = useState('');
  const [manualOrderTenantId, setManualOrderTenantId] = useState('');
  const [manualOrderType, setManualOrderType] = useState<'subscription_new' | 'subscription_renewal'>(
    'subscription_new',
  );
  const [manualOrderAmount, setManualOrderAmount] = useState('');
  const [manualOrderCurrency, setManualOrderCurrency] = useState<'AED' | 'USD'>('AED');

  async function refreshAll() {
    const [apps, parts, allOrders, allBatches] = await Promise.all([
      listPartnerApplicationsAction(),
      listPartnersAction(),
      listAllPartnerOrdersAction(),
      listAllPartnerPayoutBatchesAction(),
    ]);
    if ('applications' in apps) setApplications(apps.applications);
    if ('partners' in parts) setPartners(parts.partners);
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
      if (result.invited) {
        showToast({
          title: 'Invite sent -- no Ownly account existed yet for this email.',
          description: 'They\'ll get an email with a one-time link to set up their Partner account directly.',
          tone: 'success',
        });
      } else {
        showToast({ title: `Approved -- referral code ${code.toUpperCase()} is now active.`, tone: 'success' });
      }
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

  function handleExportOrders() {
    downloadCsv(
      'ownly-referred-orders.csv',
      ['Date', 'Partner', 'Code used', 'Customer', 'Type', 'Net paid', 'Currency', 'Commission rate', 'Commission', 'Payout status'],
      (orderPartnerFilter === 'all' ? orders : orders.filter((o) => o.partner_id === orderPartnerFilter)).map((order) => [
        formatDate(order.created_at),
        partners.find((p) => p.id === order.partner_id)?.username ?? order.partner_id,
        partners.find((p) => p.id === order.partner_id)?.referral_code ?? '',
        order.tenant_name ?? '',
        orderTypeLabel(order.order_type),
        (order.net_paid_amount_minor / 100).toFixed(2),
        order.currency,
        `${(order.commission_rate * 100).toFixed(0)}%`,
        (order.commission_amount_minor / 100).toFixed(2),
        order.payout_status,
      ]),
    );
  }

  function handleExportBatches() {
    downloadCsv(
      'ownly-partner-payout-batches.csv',
      [
        'Partner',
        'Period start',
        'Period end',
        'Gross commission',
        'Currency',
        'Source breakdown',
        'Status',
        'Paid at',
        'Transfer reference',
        'Transfer fee (deducted from partner)',
        'Net transferred',
      ],
      batches.map((batch) => [
        batch.partner_username,
        formatDate(batch.period_start),
        formatDate(batch.period_end),
        (batch.total_commission_minor / 100).toFixed(2),
        batch.currency,
        Object.entries(batch.source_breakdown_minor)
          .map(([currency, minor]) => `${(minor / 100).toFixed(2)} ${currency}`)
          .join(' + '),
        batch.status,
        batch.paid_at ? formatDate(batch.paid_at) : '',
        batch.transfer_reference ?? '',
        batch.transfer_fee_minor != null ? (batch.transfer_fee_minor / 100).toFixed(2) : '',
        batch.transfer_fee_minor != null ? ((batch.total_commission_minor - batch.transfer_fee_minor) / 100).toFixed(2) : '',
      ]),
    );
  }

  function handleRecordManualOrder() {
    if (!manualOrderPartnerId) {
      showToast({ title: 'Pick a partner.', tone: 'error' });
      return;
    }
    if (!manualOrderTenantId) {
      showToast({ title: 'Pick a nursery.', tone: 'error' });
      return;
    }
    const amountMinor = Math.round(Number(manualOrderAmount) * 100);
    if (!manualOrderAmount || !Number.isFinite(amountMinor) || amountMinor <= 0) {
      showToast({ title: 'Enter a valid positive amount.', tone: 'error' });
      return;
    }
    startTransition(async () => {
      const result = await recordManualPartnerOrderAction(
        manualOrderPartnerId,
        manualOrderTenantId,
        manualOrderType,
        amountMinor,
        manualOrderCurrency,
      );
      if (result.error) {
        showToast({ title: "Couldn't record order", description: result.error, tone: 'error' });
        return;
      }
      showToast({ title: 'Manual order recorded -- commission added below.', tone: 'success' });
      setManualOrderAmount('');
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

  const displayedOrders = orderPartnerFilter === 'all' ? orders : orders.filter((o) => o.partner_id === orderPartnerFilter);
  const partnersWithOrders = partners.filter((p) => orders.some((o) => o.partner_id === p.id));

  const monthCutoff = startOfCurrentMonthUtc();
  const unbatchedOrders = orders.filter((o) => o.payout_status === 'unbatched');
  const payableByPartner = groupOrdersByPartner(
    unbatchedOrders.filter((o) => new Date(o.created_at) < monthCutoff),
  ).filter((row) => combineToAedMinor(row.by_currency) >= minPayoutAedMinor);
  const accruingByPartner = groupOrdersByPartner(unbatchedOrders.filter((o) => new Date(o.created_at) >= monthCutoff));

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
                    wants username <span className="font-mono">{app.desired_username}</span>
                    {app.desired_referral_code && (
                      <>
                        {' '}
                        · requested code <span className="font-mono">{app.desired_referral_code}</span>
                      </>
                    )}{' '}
                    · applied {formatDate(app.created_at)}
                    {app.payout_method ? ` · prefers ${app.payout_method}` : ''}
                  </p>
                  {app.pitch && <p className="mt-1 text-sm text-ink-600">{app.pitch}</p>}
                </div>
                {app.invite_pending && <Badge tone="info">Invite sent -- awaiting applicant</Badge>}
              </div>
              {!app.invite_pending && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <TextField
                    label="Referral code to issue"
                    value={
                      referralCodeDrafts[app.id] ?? app.desired_referral_code ?? app.desired_username.toUpperCase()
                    }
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
              )}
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
        {partners.length > 0 && <p className="mt-1 text-sm text-ink-500">Click a partner for their full profile and customer insight.</p>}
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
                  <tr
                    key={p.id}
                    onClick={() => setSelectedPartnerId(p.id)}
                    className="cursor-pointer hover:bg-ink-100/60"
                  >
                    <td className="py-3 pe-4 text-ink-800">
                      <span className="font-medium text-lagoon-700 underline-offset-2 hover:underline">
                        {p.display_name}
                      </span>{' '}
                      <span className="text-ink-400">@{p.username}</span>
                    </td>
                    <td className="py-3 pe-4 font-mono text-ink-700 underline-offset-2 hover:underline">
                      {p.referral_code}
                    </td>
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
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSetStatus(p.id, p.status === 'active' ? 'paused' : 'active');
                        }}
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
        <CardTitle>Record a direct-contract order</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          For a nursery signed up outside Stripe checkout (a paper/invoice contract) -- credits the introducing
          partner the same 12% (new/upgrade) or 6% (renewal) commission a real checkout would, without touching
          family checkout or print-order logic. A nursery can also earn commission the normal way, by sharing
          its own partner referral code with families -- this form is only for crediting ITS introducer on ITS
          own direct-contract subscription.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-ink-700" htmlFor="manual-order-partner">
              Partner
            </label>
            <select
              id="manual-order-partner"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-sm text-ink-900"
              value={manualOrderPartnerId}
              onChange={(e) => setManualOrderPartnerId(e.target.value)}
            >
              <option value="">Select a partner…</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.username} ({p.referral_code})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-ink-700" htmlFor="manual-order-tenant">
              Nursery
            </label>
            <select
              id="manual-order-tenant"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-sm text-ink-900"
              value={manualOrderTenantId}
              onChange={(e) => setManualOrderTenantId(e.target.value)}
            >
              <option value="">Select a nursery…</option>
              {nurseryTenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-ink-700" htmlFor="manual-order-type">
              Order type
            </label>
            <select
              id="manual-order-type"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-sm text-ink-900"
              value={manualOrderType}
              onChange={(e) => setManualOrderType(e.target.value as 'subscription_new' | 'subscription_renewal')}
            >
              <option value="subscription_new">New subscription (12%)</option>
              <option value="subscription_renewal">Renewal (6%)</option>
            </select>
          </div>
          <TextField
            label="Amount paid"
            type="number"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={manualOrderAmount}
            onChange={(e) => setManualOrderAmount(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-ink-700" htmlFor="manual-order-currency">
              Currency
            </label>
            <select
              id="manual-order-currency"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-sm text-ink-900"
              value={manualOrderCurrency}
              onChange={(e) => setManualOrderCurrency(e.target.value as 'AED' | 'USD')}
            >
              <option value="AED">AED</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>
        <div className="mt-4">
          <Button size="sm" onClick={handleRecordManualOrder} disabled={isPending}>
            Record order
          </Button>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Referred orders ({displayedOrders.length})</CardTitle>
          <div className="flex items-center gap-2">
            {partnersWithOrders.length > 0 && (
              <select
                aria-label="Filter by partner"
                className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-2 py-1.5 text-sm text-ink-900"
                value={orderPartnerFilter}
                onChange={(e) => setOrderPartnerFilter(e.target.value)}
              >
                <option value="all">All partners</option>
                {partnersWithOrders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.username} ({p.referral_code})
                  </option>
                ))}
              </select>
            )}
            {displayedOrders.length > 0 && (
              <Button size="sm" variant="secondary" onClick={handleExportOrders}>
                Export CSV
              </Button>
            )}
          </div>
        </div>
        <p className="mt-2 text-sm text-ink-500">
          Every order placed through a partner&apos;s referral code -- an actual paid subscription or Single
          Story purchase, not just a signup. A partner&apos;s own dashboard shows the same orders without the
          customer column, since partners are never told who they referred.
        </p>
        {displayedOrders.length === 0 && <p className="mt-3 text-sm text-ink-500">No referred orders yet.</p>}
        {displayedOrders.length > 0 && (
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
                {displayedOrders.map((order) => (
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
        <CardTitle>Payable this month ({payableByPartner.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Commission from every fully completed calendar month that hasn&apos;t been batched yet, and only once it
          clears the minimum payout threshold ({formatMoney(minPayoutAedMinor, 'AED')} or the USD equivalent) --
          every partner shown here is ready for &quot;Create payout batch&quot; to succeed right now. A batch
          combines every currency into one total, converting at the fixed AED/USD peg (1 USD = 3.6725 AED).
        </p>
        {payableByPartner.length === 0 && (
          <p className="mt-3 text-sm text-ink-500">
            Nothing above the payout minimum yet -- see &quot;Accruing, not yet payable&quot; below.
          </p>
        )}
        {payableByPartner.length > 0 && (
          <div className="mt-4 space-y-2">
            {payableByPartner.map((row) => {
              const partner = partners.find((p) => p.id === row.partner_id);
              const draftCurrency = payoutCurrencyDrafts[row.partner_id] ?? 'AED';
              return (
                <div
                  key={row.partner_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[rgb(var(--color-border))] p-3"
                >
                  <span className="text-sm text-ink-700">
                    <button
                      type="button"
                      onClick={() => setSelectedPartnerId(row.partner_id)}
                      className="focus-ring rounded font-medium text-lagoon-700 underline-offset-2 hover:underline"
                    >
                      {partner?.display_name ?? partner?.username ?? row.partner_id}
                    </button>{' '}
                    ·{' '}
                    {Object.entries(row.by_currency)
                      .map(([currency, v]) => `${v.count} order${v.count === 1 ? '' : 's'}, ${formatMoney(v.commission_minor, currency)}`)
                      .join(' + ')}{' '}
                    · oldest {formatDate(row.oldest_at)}
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Payout currency for ${partner?.username ?? row.partner_id}`}
                      className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-2 py-1.5 text-sm text-ink-900"
                      value={draftCurrency}
                      onChange={(e) =>
                        setPayoutCurrencyDrafts((prev) => ({ ...prev, [row.partner_id]: e.target.value as 'AED' | 'USD' }))
                      }
                      disabled={isPending}
                    >
                      <option value="AED">Pay in AED</option>
                      <option value="USD">Pay in USD</option>
                    </select>
                    <Button
                      size="sm"
                      disabled={isPending}
                      onClick={() => handleCreateBatch(row.partner_id, draftCurrency)}
                    >
                      Create payout batch
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Accruing, not yet payable ({accruingByPartner.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Commission from orders placed this calendar month. It becomes payable above once this month fully
          ends -- shown here so you can see what&apos;s building up, not just what&apos;s ready.
        </p>
        {accruingByPartner.length === 0 && <p className="mt-3 text-sm text-ink-500">Nothing accruing right now.</p>}
        {accruingByPartner.length > 0 && (
          <div className="mt-4 space-y-2">
            {accruingByPartner.map((row) => {
              const partner = partners.find((p) => p.id === row.partner_id);
              return (
                <div
                  key={row.partner_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[rgb(var(--color-border))] p-3"
                >
                  <span className="text-sm text-ink-700">
                    <button
                      type="button"
                      onClick={() => setSelectedPartnerId(row.partner_id)}
                      className="focus-ring rounded font-medium text-lagoon-700 underline-offset-2 hover:underline"
                    >
                      {partner?.display_name ?? partner?.username ?? row.partner_id}
                    </button>{' '}
                    ·{' '}
                    {Object.entries(row.by_currency)
                      .map(([currency, v]) => `${v.count} order${v.count === 1 ? '' : 's'}, ${formatMoney(v.commission_minor, currency)}`)
                      .join(' + ')}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Payout batches ({batches.length})</CardTitle>
          {batches.length > 0 && (
            <Button size="sm" variant="secondary" onClick={handleExportBatches}>
              Export CSV
            </Button>
          )}
        </div>
        {batches.length === 0 && <p className="mt-3 text-sm text-ink-500">No payout batches yet.</p>}
        <div className="mt-4 space-y-3">
          {batches.map((batch) => (
            <div key={batch.id} className="rounded-lg border border-[rgb(var(--color-border))] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-ink-700">
                  <span className="font-medium">{batch.partner_username}</span> ·{' '}
                  {formatMoney(batch.total_commission_minor, batch.currency)} · {formatDate(batch.period_start)}–
                  {formatDate(batch.period_end)}
                  {Object.keys(batch.source_breakdown_minor).length > 1 && (
                    <span className="text-ink-400">
                      {' '}
                      (from{' '}
                      {Object.entries(batch.source_breakdown_minor)
                        .map(([currency, minor]) => formatMoney(minor, currency))
                        .join(' + ')}
                      )
                    </span>
                  )}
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
              {batch.status === 'confirmed' && batch.transfer_fee_minor != null && batch.transfer_fee_minor > 0 && (
                <p className="mt-1 text-xs text-ink-500">
                  Gross {formatMoney(batch.total_commission_minor, batch.currency)} − fee{' '}
                  {formatMoney(batch.transfer_fee_minor, batch.currency)} = net{' '}
                  {formatMoney(batch.total_commission_minor - batch.transfer_fee_minor, batch.currency)} transferred
                  to the partner
                </p>
              )}
            </div>
          ))}
        </div>
      </Card>

      {selectedPartner && (() => {
        const partnerOrders = orders.filter((o) => o.partner_id === selectedPartner.id);
        const distinctCustomers = new Set(partnerOrders.map((o) => o.tenant_id).filter(Boolean)).size;
        const commissionByCurrency = partnerOrders.reduce<Record<string, number>>((acc, o) => {
          acc[o.currency] = (acc[o.currency] ?? 0) + o.commission_amount_minor;
          return acc;
        }, {});
        const countsByType = partnerOrders.reduce<Record<PartnerOrderAdminDetailRow['order_type'], number>>(
          (acc, o) => {
            acc[o.order_type] = (acc[o.order_type] ?? 0) + 1;
            return acc;
          },
          { subscription_new: 0, subscription_renewal: 0, single_story: 0 },
        );
        const countsByPayoutStatus = partnerOrders.reduce<Record<PartnerOrderAdminDetailRow['payout_status'], number>>(
          (acc, o) => {
            acc[o.payout_status] = (acc[o.payout_status] ?? 0) + 1;
            return acc;
          },
          { unbatched: 0, batched: 0, paid: 0 },
        );
        const maxTypeCount = Math.max(...Object.values(countsByType), 1);
        const maxStatusCount = Math.max(...Object.values(countsByPayoutStatus), 1);
        const payableNow = payableByPartner.find((row) => row.partner_id === selectedPartner.id)?.by_currency ?? {};

        return (
          <Modal
            open
            onClose={() => setSelectedPartnerId(null)}
            title={selectedPartner.display_name}
            maxWidthClassName="max-w-2xl"
          >
            <div className="space-y-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-lg text-lagoon-700">{selectedPartner.referral_code}</span>
                  <Badge tone={selectedPartner.status === 'active' ? 'success' : 'warning'}>
                    {selectedPartner.status}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-ink-500">
                  @{selectedPartner.username} · Approved {formatDate(selectedPartner.approved_at)}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Payout details</h3>
                <p className="mt-1 text-sm text-ink-700">
                  <span className="uppercase text-ink-400">{selectedPartner.payout_method}</span> —{' '}
                  {payoutDetailsSummary(selectedPartner)}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Payable this month</h3>
                {Object.keys(payableNow).length === 0 && (
                  <p className="mt-1 text-sm text-ink-500">Nothing payable yet for this partner.</p>
                )}
                {Object.keys(payableNow).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    {Object.entries(payableNow).map(([currency, v]) => (
                      <div key={currency} className="rounded-lg border-2 border-saffron-500 bg-ink-100 px-4 py-2">
                        <p className="text-2xl font-semibold text-ink-900">{formatMoney(v.commission_minor, currency)}</p>
                        <p className="text-xs text-ink-500">
                          {v.count} order{v.count === 1 ? '' : 's'} · ready to batch ({currency})
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Customers at a glance</h3>
                <div className="mt-2 flex flex-wrap gap-3">
                  <div className="rounded-lg bg-ink-100 px-4 py-2">
                    <p className="text-2xl font-semibold text-ink-900">{distinctCustomers}</p>
                    <p className="text-xs text-ink-500">Customers referred</p>
                  </div>
                  <div className="rounded-lg bg-ink-100 px-4 py-2">
                    <p className="text-2xl font-semibold text-ink-900">{partnerOrders.length}</p>
                    <p className="text-xs text-ink-500">Total orders</p>
                  </div>
                  {Object.entries(commissionByCurrency).map(([currency, minor]) => (
                    <div key={currency} className="rounded-lg bg-ink-100 px-4 py-2">
                      <p className="text-2xl font-semibold text-ink-900">{formatMoney(minor, currency)}</p>
                      <p className="text-xs text-ink-500">Lifetime commission ({currency})</p>
                    </div>
                  ))}
                </div>
              </div>

              {partnerOrders.length > 0 && (
                <>
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Orders by type</h3>
                    <div className="mt-2 space-y-2">
                      <MagnitudeBar label={orderTypeLabel('subscription_new')} count={countsByType.subscription_new} max={maxTypeCount} />
                      <MagnitudeBar label={orderTypeLabel('subscription_renewal')} count={countsByType.subscription_renewal} max={maxTypeCount} />
                      <MagnitudeBar label={orderTypeLabel('single_story')} count={countsByType.single_story} max={maxTypeCount} />
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Orders by payout status</h3>
                    <div className="mt-2 space-y-2">
                      <MagnitudeBar label="Unbatched" count={countsByPayoutStatus.unbatched} max={maxStatusCount} />
                      <MagnitudeBar label="Batched" count={countsByPayoutStatus.batched} max={maxStatusCount} />
                      <MagnitudeBar label="Paid" count={countsByPayoutStatus.paid} max={maxStatusCount} />
                    </div>
                  </div>
                </>
              )}
              {partnerOrders.length === 0 && (
                <p className="text-sm text-ink-500">No referred orders yet.</p>
              )}
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
