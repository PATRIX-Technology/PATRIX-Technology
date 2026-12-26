'use client';

import { useState, useTransition } from 'react';
import {
  updateGlobalSpendCapAction,
  resetGlobalSpendCapPeriodAction,
  type GlobalSpendCapRow,
} from '@/lib/actions/owner-ai-spend';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function OwnerAiSpendCapSection({ initialCap }: { initialCap: GlobalSpendCapRow | null }) {
  const [cap, setCap] = useState(initialCap);
  const [capDraft, setCapDraft] = useState(initialCap ? String(initialCap.monthlyCapUsd) : '');
  const [isPending, startTransition] = useTransition();
  const showToast = useToast();

  if (!cap) {
    return (
      <Card>
        <CardTitle>AI image-generation spend cap</CardTitle>
        <p className="mt-2 text-sm text-coral-600">Could not load the global spend cap.</p>
      </Card>
    );
  }

  const percentUsed = cap.monthlyCapUsd > 0 ? Math.min(100, Math.round((cap.currentPeriodSpendUsd / cap.monthlyCapUsd) * 100)) : 0;

  function handleSaveCap() {
    const parsed = Number(capDraft);
    startTransition(async () => {
      const result = await updateGlobalSpendCapAction(parsed);
      if (result.error) {
        showToast({ title: "Couldn't update cap", description: result.error, tone: 'error' });
        return;
      }
      setCap((prev) => (prev ? { ...prev, monthlyCapUsd: parsed } : prev));
      showToast({ title: 'Monthly cap updated.', tone: 'success' });
    });
  }

  function handleReset() {
    startTransition(async () => {
      const result = await resetGlobalSpendCapPeriodAction();
      if (result.error) {
        showToast({ title: "Couldn't reset period", description: result.error, tone: 'error' });
        return;
      }
      setCap((prev) =>
        prev ? { ...prev, currentPeriodSpendUsd: 0, periodStart: new Date().toISOString(), killSwitch: false } : prev,
      );
      showToast({ title: 'Spend period reset.', tone: 'success' });
    });
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-4">
        <CardTitle>AI image-generation spend cap</CardTitle>
        {cap.killSwitch ? (
          <Badge tone="danger">Blocked — kill switch on</Badge>
        ) : (
          <Badge tone="success">Active</Badge>
        )}
      </div>

      <div className="mt-3 flex items-baseline justify-between text-sm text-ink-600">
        <span>
          ${cap.currentPeriodSpendUsd.toFixed(2)} of ${cap.monthlyCapUsd.toFixed(2)} spent
        </span>
        <span>Period started {formatDate(cap.periodStart)}</span>
      </div>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-ink-100">
        <div
          className={`h-full rounded-full transition-all ${percentUsed >= 100 ? 'bg-coral-600' : 'bg-lagoon-600'}`}
          style={{ width: `${percentUsed}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-ink-500">
        Resets automatically on the first spend check of a new calendar month — no manual action needed in the
        ordinary case.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <TextField
          label="Monthly cap (USD)"
          type="number"
          min="1"
          step="0.01"
          value={capDraft}
          onChange={(event) => setCapDraft(event.target.value)}
          disabled={isPending}
          className="w-40"
        />
        <Button type="button" onClick={handleSaveCap} disabled={isPending}>
          Save cap
        </Button>
        <Button type="button" variant="secondary" onClick={handleReset} disabled={isPending}>
          Reset period now
        </Button>
      </div>
    </Card>
  );
}
