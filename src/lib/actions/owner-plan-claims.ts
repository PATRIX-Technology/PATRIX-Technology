'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import { sendPlanClaimLaunchEmail } from '@/lib/notifications/email';
import type { ActionResult } from './auth';

/**
 * Relies on the RPCs' own is_platform_owner() checks (migration 0116) for
 * actual authorization, same convention as owner-founding-members.ts --
 * the /owner/plan-claims PAGE is what gates and redirects an unauthorized
 * visitor away before any of these ever run.
 */

export interface PlanClaimLaunchEmailRecipient {
  tenantId: string;
  tenantName: string;
  email: string;
  planKey: string;
  billingInterval: string;
  alreadySubscribed: boolean;
  alreadySent: boolean;
}

interface LaunchEmailRecipientRow {
  tenant_id: string;
  tenant_name: string;
  user_id: string;
  email: string;
  plan_key: string;
  billing_interval: string;
  already_subscribed: boolean;
  already_sent: boolean;
}

export async function getPlanClaimLaunchEmailRecipientsAction(): Promise<
  { recipients: PlanClaimLaunchEmailRecipient[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('get_plan_claims_launch_email_recipients');
  if (error) return { error: errorMessage(error) };

  return {
    recipients: ((data ?? []) as LaunchEmailRecipientRow[]).map((row) => ({
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      email: row.email,
      planKey: row.plan_key,
      billingInterval: row.billing_interval,
      alreadySubscribed: row.already_subscribed,
      alreadySent: row.already_sent,
    })),
  };
}

export interface SendPlanClaimLaunchEmailResult extends ActionResult {
  sent?: number;
}

/**
 * Sends the "we're live, come activate your subscription" email to every
 * family tenant that claimed a plan pre-launch, isn't already an active
 * paid subscriber, and hasn't been emailed yet
 * (tenants.plan_claim_launch_email_sent_at). Marks each one sent right
 * after, so triggering this twice never double-emails anyone. Broader
 * audience than sendFoundingMemberLaunchEmailAction -- this covers every
 * plan_claims row, not just tenants with founding_member_discount = true.
 */
export async function sendPlanClaimLaunchEmailAction(): Promise<SendPlanClaimLaunchEmailResult> {
  const supabase = await createSupabaseServerClient();

  const { data: recipientRows, error: recipientsError } = await supabase.rpc(
    'get_plan_claims_launch_email_recipients',
  );
  if (recipientsError) return { error: errorMessage(recipientsError) };

  const pending = ((recipientRows ?? []) as LaunchEmailRecipientRow[]).filter(
    (row) => !row.already_subscribed && !row.already_sent,
  );
  if (pending.length === 0) return { sent: 0, message: 'No one is waiting on this email right now.' };

  await Promise.all(pending.map((row) => sendPlanClaimLaunchEmail(row.email)));

  const { error: markError } = await supabase.rpc('mark_plan_claims_launch_email_sent', {
    target_tenant_ids: pending.map((row) => row.tenant_id),
  });
  if (markError) return { error: errorMessage(markError) };

  return { sent: pending.length, message: `Sent to ${pending.length} plan claimant${pending.length === 1 ? '' : 's'}.` };
}
