/** Public contact address shown on the Contact Us page. Not a monitored
 * mailbox -- the contact form's own notification email (see
 * submitContactMessageAction) sets reply_to to the visitor's address,
 * not this one, so a reply from the founder still reaches them. */
export const CONTACT_EMAIL = 'hello@ownlystories.com';

/** Official Ownly TikTok account -- linked from the site footer. */
export const TIKTOK_URL = 'https://www.tiktok.com/@ownlystories';

/** Official Ownly Instagram account -- linked from the site footer. */
export const INSTAGRAM_URL = 'https://www.instagram.com/ownlystories';

/**
 * A WhatsApp share link with NO destination number -- opens WhatsApp
 * with the message pre-filled and lets the person sending it pick who
 * to send it to from their own contacts. Used where staff need to
 * forward something (a consent link, an order summary) to someone
 * whose number Ownly doesn't have on file -- a parent's phone number is
 * deliberately not collected for the bulk story-only consent flow (see
 * requestConsentBulkAction in src/lib/actions/children.ts), so there's
 * no number to address this to. Never the founder's own number -- that
 * was removed everywhere (see docs/DECISIONS.md "Founder contact always
 * through email, not a personal number").
 */
export function whatsappShareLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/**
 * A mailto: link addressed to CONTACT_EMAIL, with a subject and a
 * prefilled body -- used wherever a customer-facing CTA used to message
 * the founder's personal WhatsApp number directly (see
 * docs/DECISIONS.md "Founder contact always through email, not a
 * personal number").
 */
export function mailtoLink(subject: string, body: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
