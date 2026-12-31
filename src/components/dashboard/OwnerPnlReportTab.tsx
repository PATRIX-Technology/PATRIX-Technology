'use client';

import { useEffect, useState, useTransition } from 'react';
import {
  getMonthlyPnlReportAction,
  getQuarterlyPnlReportAction,
  applyMonthlyExpenseTemplatesAction,
  listMonthlyExpenseTemplatesAction,
  updateMonthlyExpenseTemplateAction,
  listMonthlyRevenueEntriesAction,
  addMonthlyRevenueEntryAction,
  deleteMonthlyRevenueEntryAction,
  type MonthlyPnlReportRow,
  type QuarterlyPnlReportRow,
  type MonthlyExpenseTemplateRow,
  type MonthlyRevenueEntryRow,
  type BreakEvenEstimate,
} from '@/lib/actions/owner-finance';
import { Card, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { TextField, Label } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';

function money(minor: number, currency: string) {
  return `${currency} ${(minor / 100).toFixed(2)}`;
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

/** Last 12 months plus the current one, most recent first, as
 * YYYY-MM-01 values -- a plain client-side list, not a query, since
 * every month is always selectable whether or not it has data yet. */
function monthOptions(): { value: string; label: string }[] {
  const now = new Date();
  const options: { value: string; label: string }[] = [];
  for (let i = 0; i < 13; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    options.push({
      value: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    });
  }
  return options;
}

function currentQuarter(): { year: number; quarter: 1 | 2 | 3 | 4 } {
  const now = new Date();
  return {
    year: now.getUTCFullYear(),
    quarter: (Math.floor(now.getUTCMonth() / 3) + 1) as 1 | 2 | 3 | 4,
  };
}

export function OwnerPnlReportTab({
  initialMonth,
  initialReport,
  initialTemplates,
  initialRevenueEntries,
  breakEven,
}: {
  initialMonth: string;
  initialReport: MonthlyPnlReportRow | null;
  initialTemplates: MonthlyExpenseTemplateRow[];
  initialRevenueEntries: MonthlyRevenueEntryRow[];
  breakEven: BreakEvenEstimate | null;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [report, setReport] = useState(initialReport);
  const [templates, setTemplates] = useState(initialTemplates);
  const [revenueEntries, setRevenueEntries] = useState(initialRevenueEntries);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [newRevenue, setNewRevenue] = useState({
    amount: '',
    currency: 'AED',
    sourceLabel: '',
    note: '',
  });
  const [quarterYear, setQuarterYear] = useState(currentQuarter().year);
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>(currentQuarter().quarter);
  const [quarterlyReport, setQuarterlyReport] = useState<QuarterlyPnlReportRow | null>(null);

  async function loadMonth(monthStart: string) {
    await applyMonthlyExpenseTemplatesAction(monthStart);
    const [reportResult, entriesResult] = await Promise.all([
      getMonthlyPnlReportAction(monthStart),
      listMonthlyRevenueEntriesAction(),
    ]);
    if ('report' in reportResult) setReport(reportResult.report);
    if ('entries' in entriesResult)
      setRevenueEntries(entriesResult.entries.filter((e) => e.month === monthStart));
  }

  useEffect(() => {
    // initialReport already covers initialMonth on first render -- this
    // only runs for a month the owner actually picks afterwards.
    if (month === initialMonth && report === initialReport) return;
    startTransition(() => {
      void loadMonth(month);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  function handleAddRevenue() {
    const amountMinor = Math.round(Number(newRevenue.amount || '0') * 100);
    startTransition(async () => {
      const result = await addMonthlyRevenueEntryAction({
        month,
        amountMinor,
        currency: newRevenue.currency,
        sourceLabel: newRevenue.sourceLabel,
        note: newRevenue.note,
      });
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setNewRevenue({ amount: '', currency: 'AED', sourceLabel: '', note: '' });
      setMessage('Revenue entry added.');
      await loadMonth(month);
    });
  }

  function handleDeleteRevenue(id: string) {
    startTransition(async () => {
      const result = await deleteMonthlyRevenueEntryAction(id);
      if (!result.error) await loadMonth(month);
    });
  }

  function handleUpdateTemplate(
    id: string,
    input: Partial<
      Pick<MonthlyExpenseTemplateRow, 'default_amount_minor' | 'is_variable' | 'is_estimate' | 'active'>
    >,
  ) {
    startTransition(async () => {
      const result = await updateMonthlyExpenseTemplateAction(id, input);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      const refreshed = await listMonthlyExpenseTemplatesAction();
      if ('templates' in refreshed) setTemplates(refreshed.templates);
    });
  }

  function handleLoadQuarter() {
    startTransition(async () => {
      const result = await getQuarterlyPnlReportAction(quarterYear, quarter);
      if ('report' in result) setQuarterlyReport(result.report);
      else setMessage(result.error);
    });
  }

  function handleExportMonth() {
    if (!report) return;
    const lines: (string | number)[][] = [
      ['Month', report.monthStart],
      [],
      ['REVENUE'],
      ...Object.entries(report.revenueByCurrency).map(([c, m]) => [c, (m / 100).toFixed(2)]),
      [],
      ['FIXED COSTS'],
      ...report.fixedCosts.map((f) => [f.category, f.currency, (f.amount_minor / 100).toFixed(2)]),
      [],
      ['VARIABLE COSTS'],
      ...report.variableCosts.map((v) => [
        v.category,
        v.currency,
        (v.amount_minor / 100).toFixed(2),
      ]),
      ...report.otherCosts.map((v) => [
        `${v.category} (uncategorized)`,
        v.currency,
        (v.amount_minor / 100).toFixed(2),
      ]),
      ...Object.entries(report.stripeFeesSyncedByCurrency).map(([c, m]) => [
        'Stripe fees (auto-synced)',
        c,
        (m / 100).toFixed(2),
      ]),
      ...Object.entries(report.partnerCommissionByCurrency).map(([c, m]) => [
        'Partner commission',
        c,
        (m / 100).toFixed(2),
      ]),
      [],
      ['SUMMARY (combined, fixed AED/USD peg)', 'AED', 'USD'],
      [
        'Total revenue',
        (report.totalRevenueAedMinor / 100).toFixed(2),
        (report.totalRevenueUsdMinor / 100).toFixed(2),
      ],
      [
        'Total fixed',
        (report.totalFixedAedMinor / 100).toFixed(2),
        (report.totalFixedUsdMinor / 100).toFixed(2),
      ],
      [
        'Total variable',
        (report.totalVariableAedMinor / 100).toFixed(2),
        (report.totalVariableUsdMinor / 100).toFixed(2),
      ],
      [
        'Operating profit',
        (report.operatingProfitAedMinor / 100).toFixed(2),
        (report.operatingProfitUsdMinor / 100).toFixed(2),
      ],
      [
        'Corporate Tax provision',
        (report.corporateTaxProvisionAedMinor / 100).toFixed(2),
        (report.corporateTaxProvisionUsdMinor / 100).toFixed(2),
      ],
      [],
      ['NON-OPERATING (see Sadaqah/Zakah -- never counted above)'],
      [
        'Sadaqah disbursed',
        (report.sadaqahDisbursedAedMinor / 100).toFixed(2),
        (report.sadaqahDisbursedUsdMinor / 100).toFixed(2),
      ],
      [
        'Final net retained',
        (report.finalNetRetainedAedMinor / 100).toFixed(2),
        (report.finalNetRetainedUsdMinor / 100).toFixed(2),
      ],
    ];
    downloadCsv(`ownly-pnl-${report.monthStart}.csv`, [], lines);
  }

  function handleExportQuarter() {
    if (!quarterlyReport) return;
    const lines: (string | number)[][] = [
      [`Q${quarterlyReport.quarter} ${quarterlyReport.year}`],
      [],
      ['SUMMARY (combined, fixed AED/USD peg)', 'AED', 'USD'],
      [
        'Total revenue',
        (quarterlyReport.totalRevenueAedMinor / 100).toFixed(2),
        (quarterlyReport.totalRevenueUsdMinor / 100).toFixed(2),
      ],
      [
        'Total fixed',
        (quarterlyReport.totalFixedAedMinor / 100).toFixed(2),
        (quarterlyReport.totalFixedUsdMinor / 100).toFixed(2),
      ],
      [
        'Total variable',
        (quarterlyReport.totalVariableAedMinor / 100).toFixed(2),
        (quarterlyReport.totalVariableUsdMinor / 100).toFixed(2),
      ],
      [
        'Operating profit',
        (quarterlyReport.operatingProfitAedMinor / 100).toFixed(2),
        (quarterlyReport.operatingProfitUsdMinor / 100).toFixed(2),
      ],
      [
        'Corporate Tax provision',
        (quarterlyReport.corporateTaxProvisionAedMinor / 100).toFixed(2),
        (quarterlyReport.corporateTaxProvisionUsdMinor / 100).toFixed(2),
      ],
      [
        'Sadaqah disbursed',
        (quarterlyReport.sadaqahDisbursedAedMinor / 100).toFixed(2),
        (quarterlyReport.sadaqahDisbursedUsdMinor / 100).toFixed(2),
      ],
      [
        'Final net retained',
        (quarterlyReport.finalNetRetainedAedMinor / 100).toFixed(2),
        (quarterlyReport.finalNetRetainedUsdMinor / 100).toFixed(2),
      ],
      [],
      [
        'BY MONTH',
        'Revenue (AED)',
        'Revenue (USD)',
        'Operating profit (AED)',
        'Operating profit (USD)',
      ],
      ...quarterlyReport.months.map((m) => [
        m.monthStart,
        (m.totalRevenueAedMinor / 100).toFixed(2),
        (m.totalRevenueUsdMinor / 100).toFixed(2),
        (m.operatingProfitAedMinor / 100).toFixed(2),
        (m.operatingProfitUsdMinor / 100).toFixed(2),
      ]),
    ];
    downloadCsv(`ownly-pnl-Q${quarterlyReport.quarter}-${quarterlyReport.year}.csv`, [], lines);
  }

  return (
    <div className="space-y-6">
      {message && (
        <p role="status" className="rounded-lg bg-ink-100 px-4 py-2 text-sm text-ink-700">
          {message}
        </p>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Monthly P&amp;L</CardTitle>
          <div className="flex items-center gap-2">
            <select
              aria-label="Month"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-sm text-ink-900"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              disabled={isPending}
            >
              {monthOptions().map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {report && (
              <Button size="sm" variant="secondary" onClick={handleExportMonth}>
                Export CSV
              </Button>
            )}
          </div>
        </div>
        <p className="mt-2 text-sm text-ink-500">
          Revenue is every paid order this month (direct or partner-referred) plus any manual entry
          below. Fixed and variable costs are pre-filled from your recurring templates further down
          -- edit a category here or in the template and it sticks for this month going forward.
          Partner commission (12%/6%) is pulled automatically, never entered by hand.
        </p>

        {!report && <p className="mt-3 text-sm text-coral-600">Could not load this month.</p>}
        {report && (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <tbody className="divide-y divide-[rgb(var(--color-border))]">
                  <tr>
                    <td className="py-2 pe-4 text-ink-600">Revenue</td>
                    <td className="py-2 pe-4 text-ink-800">
                      {Object.entries(report.revenueByCurrency).length === 0
                        ? '—'
                        : Object.entries(report.revenueByCurrency)
                            .map(([c, m]) => money(m, c))
                            .join(' + ')}
                    </td>
                  </tr>
                  {report.fixedCosts.map((f, i) => (
                    <tr key={`fixed-${i}`}>
                      <td className="py-2 pe-4 text-ink-600">{f.category} (fixed)</td>
                      <td className="py-2 pe-4 text-coral-700">
                        -{money(f.amount_minor, f.currency)}
                      </td>
                    </tr>
                  ))}
                  {report.variableCosts.map((v, i) => (
                    <tr key={`var-${i}`}>
                      <td className="py-2 pe-4 text-ink-600">{v.category} (variable)</td>
                      <td className="py-2 pe-4 text-coral-700">
                        -{money(v.amount_minor, v.currency)}
                      </td>
                    </tr>
                  ))}
                  {report.otherCosts.map((v, i) => (
                    <tr key={`other-${i}`}>
                      <td className="py-2 pe-4 text-ink-600">{v.category} (uncategorized)</td>
                      <td className="py-2 pe-4 text-coral-700">
                        -{money(v.amount_minor, v.currency)}
                      </td>
                    </tr>
                  ))}
                  {Object.entries(report.stripeFeesSyncedByCurrency).map(([c, m]) => (
                    <tr key={`stripe-fee-${c}`}>
                      <td className="py-2 pe-4 text-ink-600">
                        Stripe fees (auto-synced)
                        <span className="block text-xs text-ink-400">
                          From real Stripe balance transactions -- the manual &quot;Stripe fees &amp;
                          dispute buffer&quot; line above is a top-up for anything this missed, not a
                          duplicate.
                        </span>
                      </td>
                      <td className="py-2 pe-4 text-coral-700">-{money(m, c)}</td>
                    </tr>
                  ))}
                  {Object.entries(report.partnerCommissionByCurrency).map(([c, m]) => (
                    <tr key={`com-${c}`}>
                      <td className="py-2 pe-4 text-ink-600">Partner commission (auto, 12%/6%)</td>
                      <td className="py-2 pe-4 text-coral-700">-{money(m, c)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              <div className="rounded-lg bg-ink-100 px-4 py-2">
                <p className="text-xl font-semibold text-ink-900">
                  {money(report.totalRevenueAedMinor, 'AED')} /{' '}
                  {money(report.totalRevenueUsdMinor, 'USD')}
                </p>
                <p className="text-xs text-ink-500">Total revenue</p>
              </div>
              <div className="rounded-lg bg-ink-100 px-4 py-2">
                <p className="text-xl font-semibold text-ink-900">
                  {money(report.totalFixedAedMinor, 'AED')} /{' '}
                  {money(report.totalFixedUsdMinor, 'USD')}
                </p>
                <p className="text-xs text-ink-500">Total fixed</p>
              </div>
              <div className="rounded-lg bg-ink-100 px-4 py-2">
                <p className="text-xl font-semibold text-ink-900">
                  {money(report.totalVariableAedMinor, 'AED')} /{' '}
                  {money(report.totalVariableUsdMinor, 'USD')}
                </p>
                <p className="text-xs text-ink-500">Total variable</p>
              </div>
              <div className="rounded-lg bg-ink-100 px-4 py-2">
                <p
                  className={`text-xl font-semibold ${report.operatingProfitAedMinor >= 0 ? 'text-lagoon-700' : 'text-coral-700'}`}
                >
                  {money(report.operatingProfitAedMinor, 'AED')} /{' '}
                  {money(report.operatingProfitUsdMinor, 'USD')}
                </p>
                <p className="text-xs text-ink-500">Operating net profit</p>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-[rgb(var(--color-border))] p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                Non-operating (below operating profit, never counted above)
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <div className="rounded-lg bg-ink-100 px-4 py-2">
                  <p className="text-lg font-semibold text-ink-900">
                    {report.corporateTaxEnabled ? '-' : ''}
                    {money(report.corporateTaxProvisionAedMinor, 'AED')} /{' '}
                    {money(report.corporateTaxProvisionUsdMinor, 'USD')}
                  </p>
                  <p className="text-xs text-ink-500">
                    Corporate Tax provision
                    {!report.corporateTaxEnabled && ' (disabled -- see Overview tab)'}
                  </p>
                </div>
                <div className="rounded-lg bg-ink-100 px-4 py-2">
                  <p className="text-lg font-semibold text-ink-900">
                    {money(report.sadaqahDisbursedAedMinor, 'AED')} /{' '}
                    {money(report.sadaqahDisbursedUsdMinor, 'USD')}
                  </p>
                  <p className="text-xs text-ink-500">Sadaqah disbursed this month</p>
                </div>
                <div className="rounded-lg bg-ink-100 px-4 py-2">
                  <p
                    className={`text-lg font-semibold ${report.finalNetRetainedAedMinor >= 0 ? 'text-lagoon-700' : 'text-coral-700'}`}
                  >
                    {money(report.finalNetRetainedAedMinor, 'AED')} /{' '}
                    {money(report.finalNetRetainedUsdMinor, 'USD')}
                  </p>
                  <p className="text-xs text-ink-500">
                    Final net retained (after tax provision + Sadaqah actually sent)
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs text-ink-400">
                Zakah stays a separate, informational-only estimate (see the Zakah card above) --
                it&apos;s never subtracted here since it isn&apos;t a ledger entry.
              </p>
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardTitle>Manual revenue entries ({revenueEntries.length})</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          For a real sale this month that Stripe never saw -- a manual invoice, a bank transfer.
          Adds on top of whatever the order ledger already captured; leave empty if nothing applies.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <TextField
            label="Amount"
            type="number"
            step="0.01"
            value={newRevenue.amount}
            onChange={(e) => setNewRevenue((f) => ({ ...f, amount: e.target.value }))}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="revenueCurrency">Currency</Label>
            <select
              id="revenueCurrency"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-ink-900"
              value={newRevenue.currency}
              onChange={(e) => setNewRevenue((f) => ({ ...f, currency: e.target.value }))}
            >
              <option value="AED">AED</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <TextField
            label="Source"
            placeholder="e.g. Manual invoice -- Nursery X"
            value={newRevenue.sourceLabel}
            onChange={(e) => setNewRevenue((f) => ({ ...f, sourceLabel: e.target.value }))}
          />
          <TextField
            label="Note"
            value={newRevenue.note}
            onChange={(e) => setNewRevenue((f) => ({ ...f, note: e.target.value }))}
          />
          <Button
            onClick={handleAddRevenue}
            disabled={isPending || !newRevenue.sourceLabel || !newRevenue.amount}
          >
            Add
          </Button>
        </div>
        {revenueEntries.length > 0 && (
          <div className="mt-4 space-y-2">
            {revenueEntries.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[rgb(var(--color-border))] p-3"
              >
                <span className="text-sm text-ink-700">
                  <span className="font-medium">{money(r.amount_minor, r.currency)}</span> --{' '}
                  {r.source_label}
                  {r.note ? ` (${r.note})` : ''}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDeleteRevenue(r.id)}
                  disabled={isPending}
                >
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Recurring expense templates</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Pre-fills each month&apos;s Fixed/Variable costs above so you don&apos;t retype the same
          categories -- change a default here and it applies to any month that doesn&apos;t already
          have its own row for that category (a month you&apos;ve already edited is never
          overwritten).
        </p>
        <div className="mt-4 space-y-2">
          {templates.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[rgb(var(--color-border))] p-3"
            >
              <div>
                <p className="text-sm font-medium text-ink-800">
                  {t.category}
                  {t.is_estimate && (
                    <Badge tone="warning" className="ms-2 align-middle">
                      Estimate
                    </Badge>
                  )}
                </p>
                {t.note && <p className="text-xs text-ink-400">{t.note}</p>}
              </div>
              <div className="flex items-center gap-2">
                <TextField
                  label="Default"
                  type="number"
                  step="0.01"
                  value={(t.default_amount_minor / 100).toString()}
                  onChange={(e) =>
                    handleUpdateTemplate(t.id, {
                      default_amount_minor: Math.round(Number(e.target.value || '0') * 100),
                    })
                  }
                  disabled={isPending}
                />
                <span className="text-xs text-ink-500">{t.currency}</span>
                <label className="flex items-center gap-1 text-xs text-ink-500">
                  <input
                    type="checkbox"
                    checked={t.is_variable}
                    onChange={(e) => handleUpdateTemplate(t.id, { is_variable: e.target.checked })}
                    disabled={isPending}
                  />
                  Variable
                </label>
                <label className="flex items-center gap-1 text-xs text-ink-500">
                  <input
                    type="checkbox"
                    checked={t.is_estimate}
                    onChange={(e) => handleUpdateTemplate(t.id, { is_estimate: e.target.checked })}
                    disabled={isPending}
                  />
                  Estimate
                </label>
                <label className="flex items-center gap-1 text-xs text-ink-500">
                  <input
                    type="checkbox"
                    checked={t.active}
                    onChange={(e) => handleUpdateTemplate(t.id, { active: e.target.checked })}
                    disabled={isPending}
                  />
                  Active
                </label>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {breakEven && (
        <Card>
          <CardTitle>Break-even estimate</CardTitle>
          <p className="mt-1 text-sm text-ink-500">
            This month&apos;s recorded fixed costs are{' '}
            <strong>{money(breakEven.totalFixedCostsAedMinor, 'AED')}</strong>. Two separate
            scenarios below -- how many paying subscribers of just{' '}
            <em>one</em> type alone would cover that, using each type&apos;s cheapest active plan
            as a conservative example. Two labeled assumptions are netted out of each plan&apos;s
            price, not yet averaged from real data: Stripe&apos;s card fee (2.9% + AED 1.00 per
            charge) and the real per-story AI generation cost ($1.50/story -- separate from, and
            not double-counted with, the fixed &quot;Infra &amp; AI&quot; hosting line above) -- so
            this is an estimate, not an exact figure.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-[rgb(var(--color-border))] p-3">
              <p className="text-sm font-medium text-ink-800">
                Families on {breakEven.familyPlanName} ({money(breakEven.familyPriceAedMinor, 'AED')}/mo)
              </p>
              <p className="text-xs text-ink-500">
                AI cost: $1.50/story x {breakEven.familyStoriesPerMonth} stories/mo ={' '}
                {money(breakEven.familyAiCostAedMinor, 'AED')}/mo
              </p>
              <p className="text-xs text-ink-500">
                Money left per family after the estimated card fee and AI cost:{' '}
                {money(breakEven.familyMarginAedMinor, 'AED')}/mo
              </p>
              <p className="mt-1 text-lg font-semibold text-ink-900">
                {breakEven.familiesNeeded} families needed
              </p>
            </div>
            <div className="rounded-lg border border-[rgb(var(--color-border))] p-3">
              <p className="text-sm font-medium text-ink-800">
                Nurseries on {breakEven.nurseryPlanName} ({money(breakEven.nurseryPriceAedMinor, 'AED')}/mo)
              </p>
              <p className="text-xs text-ink-500">
                AI cost: $1.50/story x {breakEven.nurseryStoriesPerMonth} stories/mo ={' '}
                {money(breakEven.nurseryAiCostAedMinor, 'AED')}/mo
              </p>
              <p className="text-xs text-ink-500">
                Money left per nursery after the estimated card fee and AI cost:{' '}
                {money(breakEven.nurseryMarginAedMinor, 'AED')}/mo
              </p>
              <p className="mt-1 text-lg font-semibold text-ink-900">
                {breakEven.nurseriesNeeded} nurseries needed
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Quarterly summary</CardTitle>
          <div className="flex items-center gap-2">
            <select
              aria-label="Quarter year"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-sm text-ink-900"
              value={quarterYear}
              onChange={(e) => setQuarterYear(Number(e.target.value))}
            >
              {[0, 1].map((back) => {
                const y = new Date().getUTCFullYear() - back;
                return (
                  <option key={y} value={y}>
                    {y}
                  </option>
                );
              })}
            </select>
            <select
              aria-label="Quarter"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-sm text-ink-900"
              value={quarter}
              onChange={(e) => setQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
            >
              <option value={1}>Q1 (Jan-Mar)</option>
              <option value={2}>Q2 (Apr-Jun)</option>
              <option value={3}>Q3 (Jul-Sep)</option>
              <option value={4}>Q4 (Oct-Dec)</option>
            </select>
            <Button size="sm" onClick={handleLoadQuarter} disabled={isPending}>
              Load
            </Button>
            {quarterlyReport && (
              <Button size="sm" variant="secondary" onClick={handleExportQuarter}>
                Export CSV
              </Button>
            )}
          </div>
        </div>
        {!quarterlyReport && (
          <p className="mt-3 text-sm text-ink-500">Pick a quarter and load it.</p>
        )}
        {quarterlyReport && (
          <div className="mt-4 flex flex-wrap gap-3">
            <div className="rounded-lg bg-ink-100 px-4 py-2">
              <p className="text-xl font-semibold text-ink-900">
                {money(quarterlyReport.totalRevenueAedMinor, 'AED')} /{' '}
                {money(quarterlyReport.totalRevenueUsdMinor, 'USD')}
              </p>
              <p className="text-xs text-ink-500">Total revenue</p>
            </div>
            <div className="rounded-lg bg-ink-100 px-4 py-2">
              <p className="text-xl font-semibold text-ink-900">
                {money(quarterlyReport.totalFixedAedMinor, 'AED')} /{' '}
                {money(quarterlyReport.totalFixedUsdMinor, 'USD')}
              </p>
              <p className="text-xs text-ink-500">Total fixed</p>
            </div>
            <div className="rounded-lg bg-ink-100 px-4 py-2">
              <p className="text-xl font-semibold text-ink-900">
                {money(quarterlyReport.totalVariableAedMinor, 'AED')} /{' '}
                {money(quarterlyReport.totalVariableUsdMinor, 'USD')}
              </p>
              <p className="text-xs text-ink-500">Total variable</p>
            </div>
            <div className="rounded-lg bg-ink-100 px-4 py-2">
              <p
                className={`text-xl font-semibold ${quarterlyReport.operatingProfitAedMinor >= 0 ? 'text-lagoon-700' : 'text-coral-700'}`}
              >
                {money(quarterlyReport.operatingProfitAedMinor, 'AED')} /{' '}
                {money(quarterlyReport.operatingProfitUsdMinor, 'USD')}
              </p>
              <p className="text-xs text-ink-500">Operating net profit</p>
            </div>
            <div className="rounded-lg bg-ink-100 px-4 py-2">
              <p className="text-lg font-semibold text-ink-900">
                {money(quarterlyReport.corporateTaxProvisionAedMinor, 'AED')} /{' '}
                {money(quarterlyReport.corporateTaxProvisionUsdMinor, 'USD')}
              </p>
              <p className="text-xs text-ink-500">Corporate Tax provision (non-operating)</p>
            </div>
            <div className="rounded-lg bg-ink-100 px-4 py-2">
              <p className="text-lg font-semibold text-ink-900">
                {money(quarterlyReport.sadaqahDisbursedAedMinor, 'AED')} /{' '}
                {money(quarterlyReport.sadaqahDisbursedUsdMinor, 'USD')}
              </p>
              <p className="text-xs text-ink-500">Sadaqah disbursed (non-operating)</p>
            </div>
            <div className="rounded-lg bg-ink-100 px-4 py-2">
              <p
                className={`text-lg font-semibold ${quarterlyReport.finalNetRetainedAedMinor >= 0 ? 'text-lagoon-700' : 'text-coral-700'}`}
              >
                {money(quarterlyReport.finalNetRetainedAedMinor, 'AED')} /{' '}
                {money(quarterlyReport.finalNetRetainedUsdMinor, 'USD')}
              </p>
              <p className="text-xs text-ink-500">Final net retained</p>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
