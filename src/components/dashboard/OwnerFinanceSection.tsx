'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  updatePlatformFinanceConfigAction,
  addOwnerExpenseAction,
  deleteOwnerExpenseAction,
  disburseSadaqahAction,
  type PlatformFinanceConfig,
  type OwnerExpenseRow,
  type SadaqahLedgerRow,
} from '@/lib/actions/owner-finance';
import { computeZakahEstimateMinor } from '@/lib/domain/owner-finance';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField, Label } from '@/components/ui/Input';

function money(minor: number, currency: string) {
  return `${currency} ${(minor / 100).toFixed(2)}`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function OwnerFinanceSection({
  initialConfig,
  initialExpenses,
  initialSadaqah,
}: {
  initialConfig: PlatformFinanceConfig;
  initialExpenses: OwnerExpenseRow[];
  initialSadaqah: SadaqahLedgerRow[];
}) {
  const [config, setConfig] = useState(initialConfig);
  const [expenses, setExpenses] = useState(initialExpenses);
  const [sadaqah, setSadaqah] = useState(initialSadaqah);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [newExpense, setNewExpense] = useState({ category: '', amount: '', currency: 'AED', month: '', note: '' });
  const [selectedAccrued, setSelectedAccrued] = useState<Set<string>>(new Set());
  const [disburseForm, setDisburseForm] = useState({ recipient: '', reference: '' });
  const [zakahBalance, setZakahBalance] = useState('');

  const accrued = sadaqah.filter((s) => s.status === 'accrued');
  const disbursed = sadaqah.filter((s) => s.status === 'disbursed');
  const accruedTotal = accrued.reduce((sum, r) => sum + r.amount_minor, 0);
  const disbursedTotal = disbursed.reduce((sum, r) => sum + r.amount_minor, 0);

  const zakahEstimateMinor = useMemo(() => {
    const balanceMinor = Math.round(Number(zakahBalance || '0') * 100);
    return computeZakahEstimateMinor(balanceMinor, config.zakah_percent);
  }, [zakahBalance, config.zakah_percent]);

  function handleSaveConfig() {
    startTransition(async () => {
      const result = await updatePlatformFinanceConfigAction(config);
      setMessage(result.error ?? 'Finance config saved.');
    });
  }

  function handleAddExpense() {
    const amountMinor = Math.round(Number(newExpense.amount || '0') * 100);
    startTransition(async () => {
      const result = await addOwnerExpenseAction({
        category: newExpense.category,
        amountMinor,
        currency: newExpense.currency,
        expenseMonth: newExpense.month || new Date().toISOString().slice(0, 10),
        note: newExpense.note,
      });
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setNewExpense({ category: '', amount: '', currency: 'AED', month: '', note: '' });
      setMessage('Expense added.');
      // Optimistic local refresh via reload isn't available here, so just
      // prepend a best-effort local row; the page's next load reconciles.
      setExpenses((prev) => [
        {
          id: `pending-${Date.now()}`,
          category: newExpense.category,
          amount_minor: amountMinor,
          currency: newExpense.currency,
          expense_month: newExpense.month || new Date().toISOString().slice(0, 10),
          note: newExpense.note || null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    });
  }

  function handleDeleteExpense(id: string) {
    startTransition(async () => {
      const result = await deleteOwnerExpenseAction(id);
      if (!result.error) setExpenses((prev) => prev.filter((e) => e.id !== id));
    });
  }

  function toggleAccrued(id: string) {
    setSelectedAccrued((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleDisburse() {
    startTransition(async () => {
      const result = await disburseSadaqahAction(
        [...selectedAccrued],
        disburseForm.recipient,
        disburseForm.reference,
      );
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setMessage(`Disbursed ${result.disbursedCount ?? 0} entries.`);
      setSadaqah((prev) =>
        prev.map((row) =>
          selectedAccrued.has(row.id)
            ? { ...row, status: 'disbursed' as const, recipient: disburseForm.recipient, reference: disburseForm.reference }
            : row,
        ),
      );
      setSelectedAccrued(new Set());
      setDisburseForm({ recipient: '', reference: '' });
    });
  }

  return (
    <div className="space-y-6">
      {message && (
        <p role="status" className="rounded-lg bg-ink-100 px-4 py-2 text-sm text-ink-700">
          {message}
        </p>
      )}

      <Card>
        <div className="flex items-center justify-between">
          <CardTitle>Finance config</CardTitle>
          <div className="flex gap-2">
            <a href="/api/owner/finance/export?format=csv">
              <Button variant="secondary" size="sm">
                Export CSV
              </Button>
            </a>
            <a href="/api/owner/finance/export?format=pdf">
              <Button variant="secondary" size="sm">
                Export PDF
              </Button>
            </a>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField
            label="Sadaqah per paid event (AED)"
            type="number"
            step="0.01"
            value={(config.sadaqah_accrual_minor / 100).toString()}
            onChange={(e) => setConfig((c) => ({ ...c, sadaqah_accrual_minor: Math.round(Number(e.target.value || '0') * 100) }))}
          />
          <TextField
            label="Zakah rate (%)"
            type="number"
            step="0.01"
            value={(config.zakah_percent * 100).toString()}
            onChange={(e) => setConfig((c) => ({ ...c, zakah_percent: Number(e.target.value || '0') / 100 }))}
          />
          <TextField
            label="Zakah haul date"
            type="date"
            value={config.zakah_haul_date ?? ''}
            onChange={(e) => setConfig((c) => ({ ...c, zakah_haul_date: e.target.value || null }))}
          />
          <TextField
            label="Payout hold period (days)"
            type="number"
            value={config.payout_hold_period_days.toString()}
            onChange={(e) => setConfig((c) => ({ ...c, payout_hold_period_days: Number(e.target.value || '21') }))}
          />
          <TextField
            label="Min payout (USD cents)"
            type="number"
            value={config.min_payout_usd_cents.toString()}
            onChange={(e) => setConfig((c) => ({ ...c, min_payout_usd_cents: Number(e.target.value || '5000') }))}
          />
          <TextField
            label="Min payout (AED minor)"
            type="number"
            value={config.min_payout_aed_minor.toString()}
            onChange={(e) => setConfig((c) => ({ ...c, min_payout_aed_minor: Number(e.target.value || '18400') }))}
          />
        </div>
        <div className="mt-4">
          <Button onClick={handleSaveConfig} isLoading={isPending} disabled={isPending}>
            Save config
          </Button>
        </div>
      </Card>

      <Card>
        <CardTitle>Zakah estimate (informational only)</CardTitle>
        <p className="mt-2 text-sm text-ink-500">
          Not a ledger entry and never counted in P&amp;L -- enter your own net zakatable cash balance
          (after whatever liabilities you judge relevant) to see an estimate at the configured rate.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <TextField
            label="Net zakatable cash balance (AED)"
            type="number"
            step="0.01"
            value={zakahBalance}
            onChange={(e) => setZakahBalance(e.target.value)}
          />
          <div>
            <Label>Estimated Zakah due</Label>
            <p className="mt-1.5 font-display text-xl text-lagoon-700">
              {money(zakahEstimateMinor, 'AED')}
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle>Sadaqah ledger</CardTitle>
        <div className="mt-2 flex flex-wrap gap-3">
          <Badge tone="info">Accrued: {money(accruedTotal, config.sadaqah_currency)}</Badge>
          <Badge tone="success">Disbursed: {money(disbursedTotal, config.sadaqah_currency)}</Badge>
        </div>

        {accrued.length > 0 && (
          <div className="mt-4 rounded-lg border border-[rgb(var(--color-border))] p-3">
            <p className="text-sm font-medium text-ink-700">Disburse selected accrued entries</p>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <TextField
                label="Recipient"
                value={disburseForm.recipient}
                onChange={(e) => setDisburseForm((f) => ({ ...f, recipient: e.target.value }))}
              />
              <TextField
                label="Reference"
                value={disburseForm.reference}
                onChange={(e) => setDisburseForm((f) => ({ ...f, reference: e.target.value }))}
              />
              <Button onClick={handleDisburse} disabled={isPending || selectedAccrued.size === 0} isLoading={isPending}>
                Mark {selectedAccrued.size || ''} disbursed
              </Button>
            </div>
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4" />
                <th className="py-2 pe-4">Date</th>
                <th className="py-2 pe-4">Source</th>
                <th className="py-2 pe-4">Amount</th>
                <th className="py-2 pe-4">Status</th>
                <th className="py-2 pe-4">Recipient</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {sadaqah.map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pe-4">
                    {row.status === 'accrued' && (
                      <input
                        type="checkbox"
                        checked={selectedAccrued.has(row.id)}
                        onChange={() => toggleAccrued(row.id)}
                      />
                    )}
                  </td>
                  <td className="py-2 pe-4 text-ink-600">{formatDate(row.created_at)}</td>
                  <td className="py-2 pe-4 text-ink-700">{row.source_type}</td>
                  <td className="py-2 pe-4 font-medium text-ink-800">{money(row.amount_minor, row.currency)}</td>
                  <td className="py-2 pe-4">
                    <Badge tone={row.status === 'disbursed' ? 'success' : 'info'}>{row.status}</Badge>
                  </td>
                  <td className="py-2 pe-4 text-ink-600">{row.recipient ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {sadaqah.length === 0 && <p className="mt-3 text-sm text-ink-500">Nothing accrued yet.</p>}
        </div>
      </Card>

      <Card>
        <CardTitle>Expenses</CardTitle>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <TextField
            label="Category"
            value={newExpense.category}
            onChange={(e) => setNewExpense((f) => ({ ...f, category: e.target.value }))}
          />
          <TextField
            label="Amount"
            type="number"
            step="0.01"
            value={newExpense.amount}
            onChange={(e) => setNewExpense((f) => ({ ...f, amount: e.target.value }))}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expenseCurrency">Currency</Label>
            <select
              id="expenseCurrency"
              className="focus-ring rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-2 text-ink-900"
              value={newExpense.currency}
              onChange={(e) => setNewExpense((f) => ({ ...f, currency: e.target.value }))}
            >
              <option value="AED">AED</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <TextField
            label="Month"
            type="date"
            value={newExpense.month}
            onChange={(e) => setNewExpense((f) => ({ ...f, month: e.target.value }))}
          />
          <TextField
            label="Note"
            value={newExpense.note}
            onChange={(e) => setNewExpense((f) => ({ ...f, note: e.target.value }))}
          />
          <Button onClick={handleAddExpense} disabled={isPending || !newExpense.category || !newExpense.amount}>
            Add expense
          </Button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="py-2 pe-4">Month</th>
                <th className="py-2 pe-4">Category</th>
                <th className="py-2 pe-4">Amount</th>
                <th className="py-2 pe-4">Note</th>
                <th className="py-2 pe-4" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--color-border))]">
              {expenses.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 pe-4 text-ink-600">{formatDate(e.expense_month)}</td>
                  <td className="py-2 pe-4 text-ink-700">{e.category}</td>
                  <td className="py-2 pe-4 font-medium text-ink-800">{money(e.amount_minor, e.currency)}</td>
                  <td className="py-2 pe-4 text-ink-500">{e.note ?? '—'}</td>
                  <td className="py-2 pe-4">
                    <Button variant="ghost" size="sm" onClick={() => handleDeleteExpense(e.id)} disabled={isPending}>
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {expenses.length === 0 && <p className="mt-3 text-sm text-ink-500">No expenses logged yet.</p>}
        </div>
      </Card>
    </div>
  );
}
