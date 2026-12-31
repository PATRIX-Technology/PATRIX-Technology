import type { SupabaseClient } from '@supabase/supabase-js';
import { errorMessage } from '@/lib/errors';
import { notifyOfferCountdownReminder } from '@/lib/notifications/email';
import type { OfferType } from '@/lib/actions/offer-countdown';

export interface OfferCountdownRemindersResult {
  checked: number;
  remindersSent: number;
  errors: Array<{ tenantId: string; offerType: string; error: string }>;
}

interface DueCountdownRow {
  id: string;
  tenant_id: string;
  offer_type: string;
  expires_at: string;
}

/** Remind once, when a tenant's offer_countdowns row (migration 0115) is
 * within this window of expiring, unclaimed. Wider than the hourly cron
 * cadence (not 1:1 with it) so a delayed or missed GitHub Actions run
 * doesn't let a tenant's window close without ever being checked while it
 * still qualified. Strictly deduplicated per tenant/offer_type via
 * reminder_sent_at -- see offer_countdowns' unique(tenant_id, offer_type)
 * constraint, so there's at most one row (and so at most one reminder)
 * per tenant per offer ever, however many times a due row is re-checked. */
const REMINDER_WINDOW = '2 hours';

/**
 * At most one automated reminder per tenant/offer -- fired from
 * /api/cron/offer-countdown-reminders (hourly, same GitHub Actions
 * pattern as retention-sweep/stripe-fee-sync). Must run with a
 * service-role client: it needs auth.admin.getUserById to resolve an
 * email address, same as every other email address lookup in this
 * codebase that can't go through PostgREST (auth.users isn't exposed to
 * it directly -- see get_platform_users()/get_founding_member_launch_
 * email_recipients() using a SECURITY DEFINER SQL join instead; this
 * job uses the Admin API version of the same idea since it already has
 * a service-role client in hand).
 *
 * Claims due rows atomically via claim_due_offer_countdown_reminders()
 * (migration 0122, FOR UPDATE SKIP LOCKED, same pattern as
 * claim_next_story_job() in migration 0006) *before* sending anything --
 * a row is only ever sent by the one invocation that actually claimed it,
 * so two overlapping cron runs (a delayed GitHub Actions run overlapping
 * a retry, or two schedulers briefly running side by side during the
 * planned Vercel Cron migration) can never both email the same tenant.
 * If the send itself then fails, the claim is released (reminder_sent_at
 * reset to null) so the next run retries it -- the previous select-then-
 * update version had the opposite bug (both could send, only one write
 * would "win"); this only risks the inverse (a very rare crash between
 * claiming and sending leaves the row claimed with no email sent until a
 * human notices), which an hourly cron on a 2-hour window self-heals via
 * the next due check only if that next check also attempts the row --
 * it won't, since claimed_at and reminder_sent_at are now both
 * non-reclaimable here by design (same tradeoff retention-sweep already
 * accepts for its own single-step jobs); a crash between claim and send
 * is far cheaper to resolve by hand (one row, one email) than to build a
 * stale-reclaim sweep for, unlike claim_next_story_job's multi-minute
 * image generation.
 */
export async function runOfferCountdownRemindersOnce(
  supabase: SupabaseClient,
): Promise<OfferCountdownRemindersResult> {
  const { data: rows, error } = await supabase.rpc('claim_due_offer_countdown_reminders', {
    reminder_window: REMINDER_WINDOW,
  });
  if (error) throw error;

  const due = (rows ?? []) as DueCountdownRow[];
  const result: OfferCountdownRemindersResult = { checked: due.length, remindersSent: 0, errors: [] };

  for (const row of due) {
    try {
      const { data: member } = await supabase
        .from('tenant_members')
        .select('user_id')
        .eq('tenant_id', row.tenant_id)
        .limit(1)
        .maybeSingle();
      if (!member) continue;

      const { data: userResult } = await supabase.auth.admin.getUserById(member.user_id);
      const email = userResult.user?.email;
      if (!email) continue;

      await notifyOfferCountdownReminder(email, row.offer_type as OfferType, row.expires_at);
      result.remindersSent += 1;
    } catch (err) {
      // The claim already landed (reminder_sent_at is set) -- release it
      // so the next run retries this row instead of silently skipping it
      // forever. Best-effort: if this particular update fails too, the
      // row stays claimed and needs a manual nudge (see the function doc
      // comment above for why that's an acceptable, rare failure mode).
      await supabase
        .from('offer_countdowns')
        .update({ reminder_sent_at: null })
        .eq('id', row.id);
      result.errors.push({ tenantId: row.tenant_id, offerType: row.offer_type, error: errorMessage(err) });
    }
  }

  return result;
}
