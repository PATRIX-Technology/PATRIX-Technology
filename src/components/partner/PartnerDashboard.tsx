'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { updatePartnerPayoutDetailsAction } from '@/lib/actions/partner-dashboard';
import type {
  PartnerOrderRow,
  PartnerPayoutBatchRow,
  PartnerCustomerRow,
  PartnerPayoutThreshold,
} from '@/lib/actions/partner-dashboard';
import type { PartnerContext } from '@/lib/domain/partner-session';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';
import { InviteLinkBox } from '@/components/dashboard/InviteLinkBox';
import { AED_PER_USD } from '@/lib/domain/partner-commission';

/** First instant of the current UTC calendar month -- mirrors the
 * "fully completed calendar month" hold period the owner portal and
 * create_partner_payout_batch (0070) both use. */
function startOfCurrentMonthUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Combines a set of orders' commission into one AED total at the fixed
 * peg -- same rule the minimum-payout threshold is evaluated against. */
function combineToAedMinor(group: PartnerOrderRow[]): number {
  let total = 0;
  for (const o of group) {
    total += o.currency === 'USD' ? o.commission_amount_minor * AED_PER_USD : o.commission_amount_minor;
  }
  return Math.round(total);
}

function formatMoney(minor: number, currency: string) {
  return `${currency} ${(minor / 100).toFixed(2)}`;
}

function formatDate(value: string, locale: string) {
  return new Date(value).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Client-side only -- the rows are already loaded as props, so no
 * server round-trip is needed to export them. See docs/DECISIONS.md
 * on partner self-reconciliation CSV export. */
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

function OrdersTable({
  orders,
  locale,
  orderTypeLabel,
}: {
  orders: PartnerOrderRow[];
  locale: string;
  orderTypeLabel: (type: PartnerOrderRow['order_type']) => string;
}) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <tbody className="divide-y divide-[rgb(var(--color-border))]">
          {orders.map((order) => (
            <tr key={order.id}>
              <td className="py-3 pe-4 text-ink-600">{formatDate(order.created_at, locale)}</td>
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
  );
}

export function PartnerDashboard({
  partner,
  mfaEnabled,
  orders,
  batches,
  customers,
  threshold,
  appUrl,
}: {
  partner: PartnerContext;
  appUrl: string;
  /** MFA is optional (recommended) for partners -- see docs/DECISIONS.md
   * "MFA made optional for the Partner Portal". This just drives the
   * status badge/CTA below; it doesn't gate anything in this component. */
  mfaEnabled: boolean;
  orders: PartnerOrderRow[];
  batches: PartnerPayoutBatchRow[];
  customers: PartnerCustomerRow[];
  threshold: PartnerPayoutThreshold;
}) {
  const t = useTranslations('partner.dashboard');
  const locale = useLocale();
  const [displayName, setDisplayName] = useState(partner.displayName);
  const payoutMethod = 'wio_swift' as const;
  const details = partner.payoutDetails as Record<string, string | undefined>;
  const [accountHolderName, setAccountHolderName] = useState(details.accountHolderName ?? '');
  const [bankName, setBankName] = useState(details.bankName ?? '');
  const [swiftBic, setSwiftBic] = useState(details.swiftBic ?? '');
  const [iban, setIban] = useState(details.iban ?? '');
  const [localRoutingCode, setLocalRoutingCode] = useState(details.localRoutingCode ?? '');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  function orderTypeLabel(type: PartnerOrderRow['order_type']) {
    switch (type) {
      case 'subscription_new':
        return t('orderTypeNew');
      case 'subscription_renewal':
        return t('orderTypeRenewal');
      case 'single_story':
        return t('orderTypeSingleStory');
    }
  }

  const totalUnbatchedByCurrency = orders
    .filter((o) => o.payout_status === 'unbatched')
    .reduce<Record<string, number>>((acc, o) => {
      acc[o.currency] = (acc[o.currency] ?? 0) + o.commission_amount_minor;
      return acc;
    }, {});

  // Payout eligibility is all-or-nothing for the whole past-hold pool --
  // create_partner_payout_batch (0070) batches everything unbatched and
  // past its hold period in one go, so it's never "some of these old
  // orders are payable and others aren't": either the combined total
  // clears the minimum, or none of it is payable yet.
  const monthCutoff = startOfCurrentMonthUtc();
  const unbatched = orders.filter((o) => o.payout_status === 'unbatched');
  const pastHold = unbatched.filter((o) => new Date(o.created_at) < monthCutoff);
  const accruingThisMonth = unbatched.filter((o) => new Date(o.created_at) >= monthCutoff);
  const pastHoldAedMinor = combineToAedMinor(pastHold);
  const isPayable = pastHold.length > 0 && pastHoldAedMinor >= threshold.minPayoutAedMinor;
  const payableNow = isPayable ? pastHold : [];
  const belowMinimum = !isPayable ? pastHold : [];
  const settledOrders = orders.filter((o) => o.payout_status === 'batched' || o.payout_status === 'paid');
  const nextMonthLabel = new Date(
    Date.UTC(monthCutoff.getUTCFullYear(), monthCutoff.getUTCMonth() + 1, 1),
  ).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });

  function handleExportOrders() {
    downloadCsv(
      `ownly-partner-orders-${partner.referralCode}.csv`,
      ['Date', 'Type', 'Net paid', 'Currency', 'Commission rate', 'Commission', 'Payout status'],
      orders.map((o) => [
        formatDate(o.created_at, locale),
        orderTypeLabel(o.order_type),
        (o.net_paid_amount_minor / 100).toFixed(2),
        o.currency,
        `${(o.commission_rate * 100).toFixed(0)}%`,
        (o.commission_amount_minor / 100).toFixed(2),
        o.payout_status,
      ]),
    );
  }

  function handleExportPayouts() {
    downloadCsv(
      `ownly-partner-payouts-${partner.referralCode}.csv`,
      ['Period start', 'Period end', 'Gross commission', 'Currency', 'Transfer fee', 'Net received', 'Status', 'Paid at'],
      batches.map((b) => [
        formatDate(b.period_start, locale),
        formatDate(b.period_end, locale),
        (b.total_commission_minor / 100).toFixed(2),
        b.currency,
        b.transfer_fee_minor != null ? (b.transfer_fee_minor / 100).toFixed(2) : '',
        b.transfer_fee_minor != null ? ((b.total_commission_minor - b.transfer_fee_minor) / 100).toFixed(2) : '',
        b.status,
        b.paid_at ? formatDate(b.paid_at, locale) : '',
      ]),
    );
  }

  async function handleSave() {
    setSaving(true);
    setSaveMessage(null);
    const payoutDetails = {
      accountHolderName: accountHolderName.trim(),
      bankName: bankName.trim(),
      swiftBic: swiftBic.trim().toUpperCase(),
      iban: iban.trim().toUpperCase().replace(/\s+/g, ''),
      localRoutingCode: localRoutingCode.trim().toUpperCase(),
    };
    const result = await updatePartnerPayoutDetailsAction({ displayName, payoutMethod, payoutDetails });
    setSaving(false);
    setSaveMessage(result.error ? result.error : t('saved'));
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{t('referralCodeTitle')}</CardTitle>
            <p className="mt-1 font-mono text-2xl tracking-wide text-lagoon-700">{partner.referralCode}</p>
          </div>
          <Badge tone={partner.status === 'active' ? 'success' : 'warning'}>{partner.status}</Badge>
        </div>
        <p className="mt-3 text-sm text-ink-500">{t('referralCodeBody')}</p>
        <div className="mt-4">
          <InviteLinkBox
            appUrl={appUrl}
            locale={locale}
            tenantType="family"
            referralCode={partner.referralCode}
            paramName="partner"
            copy={{
              copyLink: t('copyLink'),
              copied: t('copied'),
              shareButton: t('shareButton'),
              shareTitle: t('shareTitle'),
              shareText: t('shareText'),
              emailButton: t('emailButton'),
            }}
          />
        </div>
        {Object.keys(totalUnbatchedByCurrency).length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3">
            {Object.entries(totalUnbatchedByCurrency).map(([currency, minor]) => (
              <Badge key={currency} tone="info">
                {formatMoney(minor, currency)} {t('accruing')}
              </Badge>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>{t('securityTitle')}</CardTitle>
        <div className="mt-3 flex items-center gap-2">
          <p className="text-sm font-medium text-ink-700">{t('twoFactorLabel')}</p>
          <Badge tone={mfaEnabled ? 'success' : 'warning'}>
            {mfaEnabled ? t('mfaStatusOn') : t('mfaStatusRecommended')}
          </Badge>
        </div>
        <p className="mt-1 max-w-xl text-sm text-ink-600">
          {mfaEnabled ? t('mfaEnabledDescription') : t('mfaDisabledDescription')}
        </p>
        {!mfaEnabled && (
          <Link
            href={`/${locale}/partner/mfa-enroll`}
            className="focus-ring mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-lagoon-600 px-3 py-1.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-lagoon-700 active:bg-lagoon-800"
          >
            {t('mfaEnableButton')}
          </Link>
        )}
      </Card>

      <Card>
        <CardTitle>
          {t('customersTitle')} ({customers.length})
        </CardTitle>
        {customers.length === 0 && <p className="mt-3 text-sm text-ink-500">{t('noCustomers')}</p>}
        {customers.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pe-4">{t('colCustomer')}</th>
                  <th className="py-2 pe-4">{t('colOrders')}</th>
                  <th className="py-2 pe-4">{t('colLifetimeCommission')}</th>
                  <th className="py-2 pe-4">{t('colStatus')}</th>
                  <th className="py-2 pe-4">{t('colNextRenewal')}</th>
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
                          {c.cancel_at_period_end ? t('cancelling') : ''}
                        </Badge>
                      ) : (
                        <span className="text-ink-400">{t('singleStoryOnly')}</span>
                      )}
                    </td>
                    <td className="py-3 pe-4 text-ink-600">
                      {c.next_renewal_date ? formatDate(c.next_renewal_date, locale) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>{t('payoutDetailsTitle')}</CardTitle>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('displayNameLabel')}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            disabled={saving}
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-ink-700">{t('payoutMethodLabel')}</label>
            <p className="text-sm text-ink-900">{t('payoutMethodWio')}</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('accountHolderNameLabel')}
            value={accountHolderName}
            onChange={(e) => setAccountHolderName(e.target.value)}
            disabled={saving}
          />
          <TextField
            label={t('bankNameLabel')}
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            disabled={saving}
          />
          <TextField
            label={t('swiftBicLabel')}
            value={swiftBic}
            onChange={(e) => setSwiftBic(e.target.value)}
            disabled={saving}
          />
          <TextField
            label={t('ibanLabel')}
            hint={t('ibanHint')}
            value={iban}
            onChange={(e) => setIban(e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, ''))}
            disabled={saving}
          />
          <TextField
            label={t('localRoutingCodeLabel')}
            hint={t('localRoutingCodeHint')}
            value={localRoutingCode}
            onChange={(e) => setLocalRoutingCode(e.target.value)}
            disabled={saving}
          />
        </div>
        {saveMessage && <p className="mt-3 text-sm text-ink-600">{saveMessage}</p>}
        <div className="mt-4">
          <Button onClick={handleSave} isLoading={saving} disabled={saving}>
            {t('save')}
          </Button>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>
            {t('payoutsTitle')} ({batches.length})
          </CardTitle>
          {batches.length > 0 && (
            <Button size="sm" variant="secondary" onClick={handleExportPayouts}>
              {t('exportCsv')}
            </Button>
          )}
        </div>
        {batches.length === 0 && <p className="mt-3 text-sm text-ink-500">{t('noPayouts')}</p>}
        {batches.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                  <th className="py-2 pe-4">{t('colPeriod')}</th>
                  <th className="py-2 pe-4">{t('colTotal')}</th>
                  <th className="py-2 pe-4">{t('colFee')}</th>
                  <th className="py-2 pe-4">{t('colNet')}</th>
                  <th className="py-2 pe-4">{t('colStatus')}</th>
                  <th className="py-2 pe-4">{t('colPaid')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--color-border))]">
                {batches.map((batch) => (
                  <tr key={batch.id}>
                    <td className="py-3 pe-4 text-ink-600">
                      {formatDate(batch.period_start, locale)} – {formatDate(batch.period_end, locale)}
                    </td>
                    <td className="py-3 pe-4 font-medium text-ink-800">
                      {formatMoney(batch.total_commission_minor, batch.currency)}
                    </td>
                    <td className="py-3 pe-4 text-ink-600">
                      {batch.transfer_fee_minor != null ? formatMoney(batch.transfer_fee_minor, batch.currency) : '—'}
                    </td>
                    <td className="py-3 pe-4 font-medium text-ink-800">
                      {batch.transfer_fee_minor != null
                        ? formatMoney(batch.total_commission_minor - batch.transfer_fee_minor, batch.currency)
                        : '—'}
                    </td>
                    <td className="py-3 pe-4">
                      <Badge tone={payoutStatusTone(batch.status)}>{batch.status}</Badge>
                    </td>
                    <td className="py-3 pe-4 text-ink-600">
                      {batch.paid_at ? formatDate(batch.paid_at, locale) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>
            {t('ordersTitle')} ({orders.length})
          </CardTitle>
          {orders.length > 0 && (
            <Button size="sm" variant="secondary" onClick={handleExportOrders}>
              {t('exportCsv')}
            </Button>
          )}
        </div>
        {orders.length === 0 && <p className="mt-3 text-sm text-ink-500">{t('noOrders')}</p>}

        {payableNow.length > 0 && (
          <div className="mt-4 rounded-lg border-2 border-lagoon-500 bg-ink-100 p-3">
            <p className="text-sm font-semibold text-ink-900">
              {t('payableNowTitle')} ({payableNow.length})
            </p>
            <p className="mt-1 text-xs text-ink-500">
              {t('payableNowReason', { total: formatMoney(pastHoldAedMinor, 'AED') })}
            </p>
            <OrdersTable orders={payableNow} locale={locale} orderTypeLabel={orderTypeLabel} />
          </div>
        )}

        {belowMinimum.length > 0 && (
          <div className="mt-4 rounded-lg border border-[rgb(var(--color-border))] p-3">
            <p className="text-sm font-semibold text-ink-900">
              {t('belowMinimumTitle')} ({belowMinimum.length})
            </p>
            <p className="mt-1 text-xs text-ink-500">
              {t('belowMinimumReason', {
                total: formatMoney(pastHoldAedMinor, 'AED'),
                minimum: formatMoney(threshold.minPayoutAedMinor, 'AED'),
              })}
            </p>
            <OrdersTable orders={belowMinimum} locale={locale} orderTypeLabel={orderTypeLabel} />
          </div>
        )}

        {accruingThisMonth.length > 0 && (
          <div className="mt-4 rounded-lg border border-[rgb(var(--color-border))] p-3">
            <p className="text-sm font-semibold text-ink-900">
              {t('accruingTitle')} ({accruingThisMonth.length})
            </p>
            <p className="mt-1 text-xs text-ink-500">{t('accruingReason', { month: nextMonthLabel })}</p>
            <OrdersTable orders={accruingThisMonth} locale={locale} orderTypeLabel={orderTypeLabel} />
          </div>
        )}

        {settledOrders.length > 0 && (
          <div className="mt-4 rounded-lg border border-[rgb(var(--color-border))] p-3">
            <p className="text-sm font-semibold text-ink-900">
              {t('settledTitle')} ({settledOrders.length})
            </p>
            <p className="mt-1 text-xs text-ink-500">{t('settledReason')}</p>
            <OrdersTable orders={settledOrders} locale={locale} orderTypeLabel={orderTypeLabel} />
          </div>
        )}
      </Card>
    </div>
  );
}
