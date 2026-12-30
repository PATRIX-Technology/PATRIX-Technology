'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import { sendFoundingMemberLaunchEmail } from '@/lib/notifications/email';
import type { ActionResult } from './auth';

/**
 * Relies on the RPCs' own is_platform_owner() checks (migration 0110) for
 * actual authorization, same convention as go-live-checklist.ts -- the
 * /owner/founding-members PAGE is what gates and redirects an
 * unauthorized visitor away before any of these ever run.
 */

export interface FoundingMemberLaunchEmailRecipient {
  tenantId: string;
  tenantName: string;
  email: string;
  alreadySubscribed: boolean;
  alreadySent: boolean;
}

interface LaunchEmailRecipientRow {
  tenant_id: string;
  tenant_name: string;
  user_id: string;
  email: string;
  already_subscribed: boolean;
  already_sent: boolean;
}

export async function getFoundingMemberLaunchEmailRecipientsAction(): Promise<
  { recipients: FoundingMemberLaunchEmailRecipient[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('get_founding_member_launch_email_recipients');
  if (error) return { error: errorMessage(error) };

  return {
    recipients: ((data ?? []) as LaunchEmailRecipientRow[]).map((row) => ({
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      email: row.email,
      alreadySubscribed: row.already_subscribed,
      alreadySent: row.already_sent,
    })),
  };
}

export interface SendFoundingMemberLaunchEmailResult extends ActionResult {
  sent?: number;
}

/**
 * Sends the "we're live, come subscribe" email to every Founding Member
 * tenant that: locked in the discount, isn't already an active paid
 * subscriber, and hasn't been emailed yet (tenants.founding_member_launch_email_sent_at).
 * Marks each one sent right after, so triggering this twice never
 * double-emails anyone. Rates come live from founding_member_program
 * (get_founding_member_status), never hardcoded, so the email always
 * states whatever the founder currently has configured.
 */
export async function sendFoundingMemberLaunchEmailAction(): Promise<SendFoundingMemberLaunchEmailResult> {
  const supabase = await createSupabaseServerClient();

  const { data: recipientRows, error: recipientsError } = await supabase.rpc(
    'get_founding_member_launch_email_recipients',
  );
  if (recipientsError) return { error: errorMessage(recipientsError) };

  const pending = ((recipientRows ?? []) as LaunchEmailRecipientRow[]).filter(
    (row) => !row.already_subscribed && !row.already_sent,
  );
  if (pending.length === 0) return { sent: 0, message: 'No one is waiting on this email right now.' };

  const { data: status, error: statusError } = await supabase
    .rpc('get_founding_member_status')
    .single<{ discount_percent: number; monthly_discount_percent: number }>();
  if (statusError || !status) return { error: statusError?.message ?? 'Could not load the current discount rates.' };

  await Promise.all(
    pending.map((row) =>
      sendFoundingMemberLaunchEmail(row.email, {
        annualPercent: status.discount_percent,
        monthlyPercent: status.monthly_discount_percent,
      }),
    ),
  );

  const { error: markError } = await supabase.rpc('mark_founding_member_launch_email_sent', {
    target_tenant_ids: pending.map((row) => row.tenant_id),
  });
  if (markError) return { error: errorMessage(markError) };

  return { sent: pending.length, message: `Sent to ${pending.length} founding member${pending.length === 1 ? '' : 's'}.` };
}
