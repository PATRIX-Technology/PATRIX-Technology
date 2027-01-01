'use client';

import { useMemo, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import {
  setGoLiveChecklistStatusAction,
  setGoLiveChecklistNotesAction,
  type GoLiveChecklistItemRow,
  type GoLiveChecklistStatus,
} from '@/lib/actions/go-live-checklist';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

/** Fixed section order + item-id-per-section, matching migration 0075's
 * seed exactly -- the DB only stores state, this component (via
 * messages/*.json) owns the display copy and ordering. */
const SECTIONS: { key: string; itemIds: string[] }[] = [
  {
    key: 'legal_banking',
    itemIds: [
      'legal_trade_license',
      'legal_wio_bank',
      'legal_partner_terms',
      'legal_corporate_tax_registration',
      'legal_accountant_appointment',
      'legal_documents_drive',
    ],
  },
  {
    key: 'stripe_cutover',
    itemIds: [
      'stripe_live_keys',
      'stripe_live_prices',
      'stripe_live_webhook',
      'stripe_live_test_purchase',
      'stripe_livemode_isolation_verified',
      'stripe_fee_sync_confirmed',
      'stripe_fee_sync_first_prod_run_verified',
      'stripe_cutover_remove_prelaunch_plan_claim_message',
      'stripe_cutover_email_plan_claimants_on_launch',
      'stripe_cutover_email_all_registered_users_on_launch',
    ],
  },
  { key: 'data_cleanup', itemIds: ['cleanup_demo_records', 'cleanup_finance_entries'] },
  {
    key: 'email_domain',
    itemIds: ['email_dns_verified', 'email_contact_live_test', 'support_whatsapp_mobile'],
  },
  {
    key: 'final_qa',
    itemIds: [
      'qa_supabase_backups',
      'qa_ai_spend_cap',
      'qa_pnl_report',
      'qa_dependency_audit',
      'gemini_billing_paygo',
      'qa_bilingual_smoke_test',
      'partner_payout_fee_terms_live',
      'qa_checkout_48h_rule',
      'qa_announce_launch',
    ],
  },
  {
    key: 'post_incorporation',
    itemIds: [
      'post_incorp_license_number_placement',
      'post_incorp_last_updated_refresh',
      'post_incorp_wio_payout_invoice_alignment',
      'post_incorp_attribution_stacking_clawback_verification',
    ],
  },
  {
    key: 'security_pre_launch',
    itemIds: ['security_github_repo_private', 'security_vercel_cron_migration', 'security_vendor_2fa'],
  },
  {
    key: 'security_post_launch',
    itemIds: ['security_rotate_exposed_api_keys'],
  },
];

/** Recurring maintenance, not one-time launch readiness -- excluded from
 * readinessPercent below so an ongoing monthly task can never hold the
 * launch-readiness bar below 100%. No automatic monthly reset exists:
 * marking one "done" just marks it done, same simple status model as
 * every other item here -- it's on the owner to revisit it each month. */
const RECURRING_SECTION: { key: string; itemIds: string[] } = {
  key: 'recurring_monthly',
  itemIds: ['recurring_security_access_review', 'recurring_remove_unused_access'],
};

const STATUS_BADGE_TONE: Record<GoLiveChecklistStatus, 'success' | 'neutral' | 'danger'> = {
  done: 'success',
  pending: 'neutral',
  blocked: 'danger',
};

export function OwnerGoLiveSection({ initialItems }: { initialItems: GoLiveChecklistItemRow[] }) {
  const t = useTranslations('ownerGoLive');
  const [items, setItems] = useState(initialItems);
  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();
  const showToast = useToast();

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  const { doneCount, totalCount } = useMemo(() => {
    const total = SECTIONS.reduce((sum, section) => sum + section.itemIds.length, 0);
    const done = items.filter((item) => item.status === 'done').length;
    return { doneCount: done, totalCount: total };
  }, [items]);
  const readinessPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  function patchItem(id: string, patch: Partial<GoLiveChecklistItemRow>) {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function handleSetStatus(id: string, status: GoLiveChecklistStatus) {
    const previous = byId.get(id);
    patchItem(id, { status, completed_at: status === 'done' ? new Date().toISOString() : null });
    startTransition(async () => {
      const result = await setGoLiveChecklistStatusAction(id, status);
      if (result.error) {
        if (previous) patchItem(id, previous);
        showToast({ title: "Couldn't update item", description: result.error, tone: 'error' });
      }
    });
  }

  function handleSaveNotes(id: string) {
    const notes = notesDrafts[id] ?? '';
    startTransition(async () => {
      const result = await setGoLiveChecklistNotesAction(id, notes);
      if (result.error) {
        showToast({ title: "Couldn't save note", description: result.error, tone: 'error' });
        return;
      }
      patchItem(id, { notes: notes.trim() || null });
      showToast({ title: t('actions.saved'), tone: 'success' });
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex items-center justify-between gap-4">
          <CardTitle>{t('readinessLabel')}</CardTitle>
          <span className="text-sm font-medium text-ink-600">
            {t('readinessCount', { done: doneCount, total: totalCount })}
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={readinessPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-3 h-3 overflow-hidden rounded-full bg-ink-100"
        >
          <div
            className="h-full rounded-full bg-lagoon-600 transition-all"
            style={{ width: `${readinessPercent}%` }}
          />
        </div>
      </Card>

      {[...SECTIONS, RECURRING_SECTION].map((section) => (
        <Card key={section.key}>
          <CardTitle>{t(`sections.${section.key}`)}</CardTitle>
          <div className="mt-4 flex flex-col gap-4">
            {section.itemIds.map((itemId) => {
              const item = byId.get(itemId);
              const status = item?.status ?? 'pending';
              return (
                <div
                  key={itemId}
                  className="rounded-xl border border-[rgb(var(--color-border))] p-4"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={status === 'done'}
                      disabled={isPending}
                      onChange={(event) =>
                        handleSetStatus(itemId, event.target.checked ? 'done' : 'pending')
                      }
                      className="mt-1 h-5 w-5 shrink-0 accent-lagoon-600"
                      aria-label={t(`items.${itemId}.title`)}
                    />
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-ink-900">{t(`items.${itemId}.title`)}</p>
                        <Badge tone={STATUS_BADGE_TONE[status]}>{t(`status.${status}`)}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-ink-600">
                        <span className="font-medium text-ink-700">{t('whyLabel')}:</span>{' '}
                        {t(`items.${itemId}.why`)}
                      </p>
                      <p className="mt-1 text-sm text-ink-600">
                        <span className="font-medium text-ink-700">{t('whatLabel')}:</span>{' '}
                        {t(`items.${itemId}.what`)}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant={status === 'blocked' ? 'danger' : 'secondary'}
                          disabled={isPending}
                          onClick={() =>
                            handleSetStatus(itemId, status === 'blocked' ? 'pending' : 'blocked')
                          }
                        >
                          {status === 'blocked'
                            ? t('actions.markPending')
                            : t('actions.markBlocked')}
                        </Button>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={notesDrafts[itemId] ?? item?.notes ?? ''}
                          onChange={(event) =>
                            setNotesDrafts((prev) => ({ ...prev, [itemId]: event.target.value }))
                          }
                          placeholder={t('actions.notesPlaceholder')}
                          className="focus-ring min-w-0 flex-1 rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))] px-3 py-1.5 text-sm text-ink-900 placeholder:text-ink-400"
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() => handleSaveNotes(itemId)}
                        >
                          {t('actions.saveNote')}
                        </Button>
                      </div>
                      {item?.completed_at && status === 'done' && (
                        <p className="mt-2 text-xs text-ink-400">
                          {new Date(item.completed_at).toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ))}
    </div>
  );
}
