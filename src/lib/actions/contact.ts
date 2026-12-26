'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { enforceRateLimit, RateLimitExceededError } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/request-ip';
import { sendEmail } from '@/lib/notifications/email';
import type { ActionResult } from './auth';

/** Same shape/reasoning as demo-request.ts's rate limit -- a public,
 * unauthenticated form with no legitimate reason for repeat submission. */
const CONTACT_RATE_LIMIT = { limit: 3, windowMs: 15 * 60 * 1000 };

/** Where every contact-form submission notifies -- the founder's own
 * inbox, same as every other notification (see NOTIFICATION_RECIPIENT
 * in src/lib/notifications/email.ts); CONTACT_EMAIL is only the
 * public-facing address shown on the page, not a monitored mailbox. */
const NOTIFICATION_RECIPIENT = 'yousefhawwari@gmail.com';

/**
 * Public "Contact us" form (src/app/[locale]/contact/page.tsx), alongside
 * the existing WhatsApp CTA on that page. Mirrors submitDemoRequestAction's
 * shape exactly: writes a durable row to contact_messages first (migration
 * 0074), then best-effort emails the founder -- the email can silently fail
 * without losing the submission or telling the visitor anything went wrong.
 *
 * Spam defence: the IP rate limit above, plus a honeypot field (`company`)
 * that only a bot would fill in -- a real visitor never sees it (visually
 * hidden in ContactForm). A filled honeypot returns a fake success without
 * writing anything or sending any email, so a bot gets no signal its
 * submission was rejected.
 *
 * reply_to is set to the VISITOR's own email, not the founder's -- so
 * replying from Gmail goes straight back to them, at zero mailbox cost
 * for hello@ownlystories.com (see docs/DECISIONS.md "Resend custom
 * domain + reply-to routing").
 */
export async function submitContactMessageAction(locale: string, formData: FormData): Promise<ActionResult> {
  // Honeypot: a hidden field real visitors never fill in.
  if (String(formData.get('company') ?? '').trim()) {
    return { message: "Thanks! We'll be in touch shortly." };
  }

  try {
    const ip = await getClientIp();
    await enforceRateLimit(`contact-message:${ip}`, CONTACT_RATE_LIMIT.limit, CONTACT_RATE_LIMIT.windowMs);
  } catch (error) {
    if (error instanceof RateLimitExceededError) return { error: error.message };
    throw error;
  }

  const name = String(formData.get('name') ?? '').trim();
  const email = String(formData.get('email') ?? '').trim();
  const message = String(formData.get('message') ?? '').trim();

  if (!name || !email || !message) {
    return { error: 'Please share your name, email, and message.' };
  }

  const supabase = await createSupabaseServerClient();
  const { error: insertError } = await supabase.from('contact_messages').insert({
    name,
    email,
    message,
    locale,
  });
  if (insertError) {
    return { error: 'Something went wrong sending your message — please try again.' };
  }

  await sendEmail(NOTIFICATION_RECIPIENT, `New contact message: ${name}`, `Name: ${name}\nEmail: ${email}\nLocale: ${locale}\n\n${message}`, {
    replyTo: email,
  });

  return { message: "Thanks! We'll be in touch shortly." };
}
