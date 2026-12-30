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
const REMINDER_WINDOW_MS = 2 * 60 * 60 * 1000;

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
 */
export async function runOfferCountdownRemindersOnce(
  supabase: SupabaseClient,
): Promise<OfferCountdownRemindersResult> {
  const now = Date.now();
  const { data: rows, error } = await supabase
    .from('offer_countdowns')
    .select('id, tenant_id, offer_type, expires_at')
    .is('claimed_at', null)
    .is('reminder_sent_at', null)
    .lte('expires_at', new Date(now + REMINDER_WINDOW_MS).toISOString())
    .gt('expires_at', new Date(now).toISOString());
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

      const { error: markError } = await supabase
        .from('offer_countdowns')
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq('id', row.id)
        .is('reminder_sent_at', null);
      if (markError) throw markError;
      result.remindersSent += 1;
    } catch (err) {
      result.errors.push({ tenantId: row.tenant_id, offerType: row.offer_type, error: errorMessage(err) });
    }
  }

  return result;
}
