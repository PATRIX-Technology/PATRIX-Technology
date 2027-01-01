'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import { sendLaunchAnnouncementEmail } from '@/lib/notifications/email';
import type { ActionResult } from './auth';

/**
 * Relies on the RPCs' own is_platform_owner() checks (migration 0124) for
 * actual authorization, same convention as owner-plan-claims.ts and
 * owner-founding-members.ts -- the /owner/go-live PAGE is what gates and
 * redirects an unauthorized visitor away before any of these ever run.
 */

export interface LaunchAnnouncementEmailRecipient {
  tenantId: string;
  tenantName: string;
  tenantType: string;
  email: string;
  alreadySubscribed: boolean;
  alreadySent: boolean;
}

interface LaunchAnnouncementRecipientRow {
  tenant_id: string;
  tenant_name: string;
  tenant_type: string;
  user_id: string;
  email: string;
  already_subscribed: boolean;
  already_sent: boolean;
}

export async function getLaunchAnnouncementEmailRecipientsAction(): Promise<
  { recipients: LaunchAnnouncementEmailRecipient[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('get_launch_announcement_email_recipients');
  if (error) return { error: errorMessage(error) };

  return {
    recipients: ((data ?? []) as LaunchAnnouncementRecipientRow[]).map((row) => ({
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      tenantType: row.tenant_type,
      email: row.email,
      alreadySubscribed: row.already_subscribed,
      alreadySent: row.already_sent,
    })),
  };
}

export interface SendLaunchAnnouncementEmailResult extends ActionResult {
  sent?: number;
}

/**
 * Sends the "we're officially live, come take your offer" email to every
 * registered tenant (family or nursery) that isn't already an active
 * paid subscriber and hasn't been emailed yet
 * (tenants.launch_announcement_email_sent_at). Marks each one sent right
 * after, so triggering this twice never double-emails anyone. Broadest
 * of the three launch-email tools -- reaches a tenant that never claimed
 * a plan or a Founding Member spot at all, which neither
 * sendFoundingMemberLaunchEmailAction nor sendPlanClaimLaunchEmailAction
 * covers.
 */
export async function sendLaunchAnnouncementEmailAction(): Promise<SendLaunchAnnouncementEmailResult> {
  const supabase = await createSupabaseServerClient();

  const { data: recipientRows, error: recipientsError } = await supabase.rpc(
    'get_launch_announcement_email_recipients',
  );
  if (recipientsError) return { error: errorMessage(recipientsError) };

  const pending = ((recipientRows ?? []) as LaunchAnnouncementRecipientRow[]).filter(
    (row) => !row.already_subscribed && !row.already_sent,
  );
  if (pending.length === 0) return { sent: 0, message: 'No one is waiting on this email right now.' };

  await Promise.all(pending.map((row) => sendLaunchAnnouncementEmail(row.email)));

  const { error: markError } = await supabase.rpc('mark_launch_announcement_email_sent', {
    target_tenant_ids: pending.map((row) => row.tenant_id),
  });
  if (markError) return { error: errorMessage(markError) };

  return {
    sent: pending.length,
    message: `Sent to ${pending.length} registered user${pending.length === 1 ? '' : 's'}.`,
  };
}
