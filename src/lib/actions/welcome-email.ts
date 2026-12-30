'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { shouldSendWelcomeEmail, resolveWelcomeEmailLocale } from '@/lib/domain/welcome-email';
import { sendWelcomeEmail } from '@/lib/notifications/email';

/**
 * Fires once per family tenant, on first authenticated dashboard load --
 * deliberately not at signup itself, so it never lands alongside
 * Supabase's own signup-confirmation email. Dedupe is atomic: the claim
 * RPC (claim_welcome_email_send, migration 0118) does an UPDATE ...
 * WHERE welcome_email_sent_at IS NULL under Postgres's own row lock, so
 * the first of any concurrent callers (duplicate tabs, refreshes) to
 * commit wins and every other one gets back false -- no check-then-send
 * race, no duplicate Resend send. Partners never reach this path at all
 * (they have no family TenantContext -- see getCurrentTenantContext);
 * nursery tenants are excluded too, since "create your first free
 * story" is family-specific framing. Never throws: sendEmail itself
 * swallows every send failure, and everything else here is wrapped too,
 * so a transient failure can never block dashboard access.
 */
export async function sendWelcomeEmailIfDueAction(locale: string): Promise<void> {
  try {
    const supabase = await createSupabaseServerClient();
    const context = await getCurrentTenantContext(supabase);
    if (!context) return;

    const { data: userData } = await supabase.auth.getUser();
    const email = userData.user?.email ?? null;

    let claimed = false;
    if (context.tenantType === 'family' && email) {
      const { data, error } = await supabase.rpc('claim_welcome_email_send', {
        target_tenant_id: context.tenantId,
      });
      claimed = !error && Boolean(data);
    }

    if (!shouldSendWelcomeEmail({ tenantType: context.tenantType, email, claimed })) return;

    const firstName = context.fullName.split(' ')[0] ?? context.fullName;
    await sendWelcomeEmail(email as string, resolveWelcomeEmailLocale(locale), firstName);
  } catch {
    // Best-effort -- see module comment above. Never blocks dashboard access.
  }
}
