'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import {
  updateGlobalSpendCapAction,
  resetGlobalSpendCapPeriodAction,
  addGeminiPaidCreditsTopupAction,
  type GlobalSpendCapRow,
  type RecentImageJobSummary,
  type GeminiPaidCreditsSummary,
} from '@/lib/actions/owner-ai-spend';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';

function formatDate(value: string, locale: string) {
  return new Date(value).toLocaleDateString(locale === 'ar' ? 'ar' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** First day of the next calendar month, UTC -- the automatic reset
 * (reset_spend_period_if_needed, migration 0077) fires on the first
 * spend check after this date, not on a schedule of its own. */
function nextResetDate(periodStart: string): Date {
  const d = new Date(periodStart);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
}

type BarTone = 'healthy' | 'warning' | 'critical' | 'blocked';

function barTone(percentUsed: number, killSwitch: boolean): BarTone {
  if (killSwitch || percentUsed >= 100) return 'blocked';
  if (percentUsed >= 80) return 'critical';
  if (percentUsed >= 50) return 'warning';
  return 'healthy';
}

const BAR_CLASS: Record<BarTone, string> = {
  healthy: 'bg-lagoon-600',
  warning: 'bg-saffron-600',
  critical: 'bg-coral-600',
  blocked: 'bg-coral-600',
};

export function OwnerAiUsageSection({
  locale,
  initialCap,
  initialJobSummary,
  initialPaidCredits,
}: {
  locale: string;
  initialCap: GlobalSpendCapRow | null;
  initialJobSummary: RecentImageJobSummary | null;
  initialPaidCredits: GeminiPaidCreditsSummary | null;
}) {
  const t = useTranslations('ownerAiUsage');
  const [cap, setCap] = useState(initialCap);
  const [capDraft, setCapDraft] = useState(initialCap ? String(initialCap.monthlyCapUsd) : '');
  const [paidCredits, setPaidCredits] = useState(initialPaidCredits);
  const [topupAmountDraft, setTopupAmountDraft] = useState('');
  const [topupNoteDraft, setTopupNoteDraft] = useState('');
  const [isPending, startTransition] = useTransition();
  const showToast = useToast();

  function handleLogTopup() {
    const parsed = Number(topupAmountDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      showToast({
        title: t('paidCredits.invalidAmountTitle'),
        tone: 'error',
      });
      return;
    }
    startTransition(async () => {
      const result = await addGeminiPaidCreditsTopupAction(parsed, topupNoteDraft);
      if (result.error) {
        showToast({
          title: t('paidCredits.logErrorTitle'),
          description: result.error,
          tone: 'error',
        });
        return;
      }
      setPaidCredits((prev) =>
        prev
          ? {
              ...prev,
              topups: [
                {
                  id: `pending-${Date.now()}`,
                  amountUsd: parsed,
                  note: topupNoteDraft.trim().length > 0 ? topupNoteDraft.trim() : null,
                  createdAt: new Date().toISOString(),
                },
                ...prev.topups,
              ],
              totalToppedUpUsd: prev.totalToppedUpUsd + parsed,
              remainingUsd: prev.remainingUsd + parsed,
              estimatedStoriesRemaining:
                (prev.remainingUsd + parsed > 0 ? prev.remainingUsd + parsed : 0) /
                prev.avgCostPerStoryUsd,
              estimatedImagesRemaining:
                (prev.remainingUsd + parsed > 0 ? prev.remainingUsd + parsed : 0) /
                prev.avgCostPerImageUsd,
            }
          : prev,
      );
      setTopupAmountDraft('');
      setTopupNoteDraft('');
      showToast({ title: t('paidCredits.loggedToast'), tone: 'success' });
    });
  }

  function handleSaveCap() {
    const parsed = Number(capDraft);
    startTransition(async () => {
      const result = await updateGlobalSpendCapAction(parsed);
      if (result.error) {
        showToast({
          title: t('spendCap.saveErrorTitle'),
          description: result.error,
          tone: 'error',
        });
        return;
      }
      setCap((prev) => (prev ? { ...prev, monthlyCapUsd: parsed } : prev));
      showToast({ title: t('spendCap.savedToast'), tone: 'success' });
    });
  }

  function handleReset() {
    startTransition(async () => {
      const result = await resetGlobalSpendCapPeriodAction();
      if (result.error) {
        showToast({
          title: t('spendCap.resetErrorTitle'),
          description: result.error,
          tone: 'error',
        });
        return;
      }
      setCap((prev) =>
        prev
          ? {
              ...prev,
              currentPeriodSpendUsd: 0,
              periodStart: new Date().toISOString(),
              killSwitch: false,
            }
          : prev,
      );
      showToast({ title: t('spendCap.resetToast'), tone: 'success' });
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        {!cap ? (
          <>
            <CardTitle>{t('spendCap.title')}</CardTitle>
            <p className="mt-2 text-sm text-coral-600">{t('spendCap.loadError')}</p>
          </>
        ) : (
          <SpendCapCard
            cap={cap}
            locale={locale}
            t={t}
            capDraft={capDraft}
            setCapDraft={setCapDraft}
            isPending={isPending}
            onSaveCap={handleSaveCap}
            onReset={handleReset}
          />
        )}
      </Card>

      <Card>
        <CardTitle>{t('billingNote.title')}</CardTitle>
        <p className="mt-2 text-sm text-ink-600">{t('billingNote.body')}</p>
      </Card>

      <Card>
        {!paidCredits ? (
          <>
            <CardTitle>{t('paidCredits.title')}</CardTitle>
            <p className="mt-2 text-sm text-coral-600">{t('paidCredits.loadError')}</p>
          </>
        ) : (
          <PaidCreditsCard
            paidCredits={paidCredits}
            locale={locale}
            t={t}
            amountDraft={topupAmountDraft}
            setAmountDraft={setTopupAmountDraft}
            noteDraft={topupNoteDraft}
            setNoteDraft={setTopupNoteDraft}
            isPending={isPending}
            onLogTopup={handleLogTopup}
          />
        )}
      </Card>

      <Card>
        <CardTitle>{t('jobs.title')}</CardTitle>
        <p className="mt-1 text-sm text-ink-500">{t('jobs.subtitle')}</p>
        {initialJobSummary && (
          <>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-[rgb(var(--color-border))] p-3 text-center">
                <p className="text-2xl font-semibold text-lagoon-600">
                  {initialJobSummary.succeeded}
                </p>
                <p className="mt-1 text-xs text-ink-500">{t('jobs.succeeded')}</p>
              </div>
              <div className="rounded-xl border border-[rgb(var(--color-border))] p-3 text-center">
                <p className="text-2xl font-semibold text-coral-600">{initialJobSummary.failed}</p>
                <p className="mt-1 text-xs text-ink-500">{t('jobs.failed')}</p>
              </div>
              <div className="rounded-xl border border-[rgb(var(--color-border))] p-3 text-center">
                <p className="text-2xl font-semibold text-saffron-600">
                  {initialJobSummary.moderationBlocked}
                </p>
                <p className="mt-1 text-xs text-ink-500">{t('jobs.moderationBlocked')}</p>
              </div>
            </div>

            <div className="mt-5">
              <p className="text-sm font-medium text-ink-700">{t('jobs.recentFailuresTitle')}</p>
              {initialJobSummary.recentFailures.length === 0 ? (
                <p className="mt-2 text-sm text-ink-500">{t('jobs.noFailures')}</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-2">
                  {initialJobSummary.recentFailures.map((job) => (
                    <li
                      key={job.id}
                      className="rounded-lg border border-[rgb(var(--color-border))] p-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={job.moderationBlocked ? 'warning' : 'danger'}>
                          {job.moderationBlocked ? t('jobs.moderationTag') : t('jobs.otherTag')}
                        </Badge>
                        <span className="text-xs text-ink-400">
                          {formatDate(job.createdAt, locale)}
                        </span>
                      </div>
                      {job.lastError && (
                        <p className="mt-1 text-xs text-ink-600">{job.lastError}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function SpendCapCard({
  cap,
  locale,
  t,
  capDraft,
  setCapDraft,
  isPending,
  onSaveCap,
  onReset,
}: {
  cap: GlobalSpendCapRow;
  locale: string;
  t: ReturnType<typeof useTranslations<'ownerAiUsage'>>;
  capDraft: string;
  setCapDraft: (value: string) => void;
  isPending: boolean;
  onSaveCap: () => void;
  onReset: () => void;
}) {
  const percentUsed =
    cap.monthlyCapUsd > 0
      ? Math.min(100, Math.round((cap.currentPeriodSpendUsd / cap.monthlyCapUsd) * 100))
      : 0;
  const tone = barTone(percentUsed, cap.killSwitch);

  const badge =
    tone === 'blocked' ? (
      <Badge tone="danger">{t('spendCap.blockedBadge')}</Badge>
    ) : tone === 'critical' ? (
      <Badge tone="danger">{t('spendCap.criticalBadge')}</Badge>
    ) : tone === 'warning' ? (
      <Badge tone="warning">{t('spendCap.warningBadge')}</Badge>
    ) : (
      <Badge tone="success">{t('spendCap.activeBadge')}</Badge>
    );

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <CardTitle>{t('spendCap.title')}</CardTitle>
        {badge}
      </div>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 text-sm text-ink-600">
        <span>
          {t('spendCap.spentOfCap', {
            spent: `$${cap.currentPeriodSpendUsd.toFixed(2)}`,
            cap: `$${cap.monthlyCapUsd.toFixed(2)}`,
          })}
        </span>
        <span>
          {t('spendCap.periodStartLabel')} {formatDate(cap.periodStart, locale)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={percentUsed}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-3 overflow-hidden rounded-full bg-ink-100"
      >
        <div
          className={`h-full rounded-full transition-all ${BAR_CLASS[tone]}`}
          style={{ width: `${percentUsed}%` }}
        />
      </div>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 text-xs text-ink-500">
        <span>{t('spendCap.resetNote')}</span>
        <span>
          {t('spendCap.nextResetLabel')}:{' '}
          {formatDate(nextResetDate(cap.periodStart).toISOString(), locale)}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <TextField
          label={t('spendCap.capInputLabel')}
          type="number"
          min="1"
          step="0.01"
          value={capDraft}
          onChange={(event) => setCapDraft(event.target.value)}
          disabled={isPending}
          className="w-40"
        />
        <Button type="button" onClick={onSaveCap} disabled={isPending}>
          {t('spendCap.saveCap')}
        </Button>
        <Button type="button" variant="secondary" onClick={onReset} disabled={isPending}>
          {t('spendCap.resetPeriod')}
        </Button>
      </div>
    </>
  );
}

function PaidCreditsCard({
  paidCredits,
  locale,
  t,
  amountDraft,
  setAmountDraft,
  noteDraft,
  setNoteDraft,
  isPending,
  onLogTopup,
}: {
  paidCredits: GeminiPaidCreditsSummary;
  locale: string;
  t: ReturnType<typeof useTranslations<'ownerAiUsage'>>;
  amountDraft: string;
  setAmountDraft: (value: string) => void;
  noteDraft: string;
  setNoteDraft: (value: string) => void;
  isPending: boolean;
  onLogTopup: () => void;
}) {
  const remainingTone = paidCredits.remainingUsd <= 0 ? 'text-coral-600' : 'text-lagoon-600';

  return (
    <>
      <CardTitle>{t('paidCredits.title')}</CardTitle>
      <p className="mt-1 text-sm text-ink-500">{t('paidCredits.subtitle')}</p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[rgb(var(--color-border))] p-3 text-center">
          <p className="text-2xl font-semibold text-ink-900">
            ${paidCredits.totalToppedUpUsd.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-ink-500">{t('paidCredits.totalToppedUp')}</p>
        </div>
        <div className="rounded-xl border border-[rgb(var(--color-border))] p-3 text-center">
          <p className="text-2xl font-semibold text-ink-900">
            ${paidCredits.totalSpentAllTimeUsd.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-ink-500">{t('paidCredits.totalSpent')}</p>
        </div>
        <div className="rounded-xl border border-[rgb(var(--color-border))] p-3 text-center">
          <p className={`text-2xl font-semibold ${remainingTone}`}>
            ${paidCredits.remainingUsd.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-ink-500">{t('paidCredits.remaining')}</p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-[rgb(var(--color-border))] p-3">
        <p className="text-sm font-medium text-ink-700">{t('paidCredits.estimateTitle')}</p>
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <p className="text-sm text-ink-600">
            {t('paidCredits.estimatedStories', {
              count: Math.max(0, Math.floor(paidCredits.estimatedStoriesRemaining)),
            })}
          </p>
          <p className="text-sm text-ink-600">
            {t('paidCredits.estimatedImages', {
              count: Math.max(0, Math.floor(paidCredits.estimatedImagesRemaining)),
            })}
          </p>
        </div>
        <p className="mt-2 text-xs text-ink-500">
          {paidCredits.isEstimateFallback
            ? t('paidCredits.estimateFromPlanningFigure', {
                costPerStory: `$${paidCredits.avgCostPerStoryUsd.toFixed(2)}`,
              })
            : t('paidCredits.estimateFromRealData', {
                costPerStory: `$${paidCredits.avgCostPerStoryUsd.toFixed(2)}`,
              })}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <TextField
          label={t('paidCredits.amountInputLabel')}
          type="number"
          min="0.01"
          step="0.01"
          value={amountDraft}
          onChange={(event) => setAmountDraft(event.target.value)}
          disabled={isPending}
          className="w-40"
        />
        <TextField
          label={t('paidCredits.noteInputLabel')}
          type="text"
          value={noteDraft}
          onChange={(event) => setNoteDraft(event.target.value)}
          disabled={isPending}
          className="w-56"
        />
        <Button type="button" onClick={onLogTopup} disabled={isPending}>
          {t('paidCredits.logTopup')}
        </Button>
      </div>

      <div className="mt-5">
        <p className="text-sm font-medium text-ink-700">{t('paidCredits.historyTitle')}</p>
        {paidCredits.topups.length === 0 ? (
          <p className="mt-2 text-sm text-ink-500">{t('paidCredits.noTopups')}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {paidCredits.topups.map((topup) => (
              <li
                key={topup.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[rgb(var(--color-border))] p-3 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink-900">
                    ${topup.amountUsd.toFixed(2)}
                  </span>
                  {topup.note && <span className="text-xs text-ink-500">{topup.note}</span>}
                </div>
                <span className="text-xs text-ink-400">{formatDate(topup.createdAt, locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
