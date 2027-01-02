/**
 * Slim contact bar shown at the top of both the public landing page and
 * the signed-in dashboard ("home" for existing users) -- see
 * docs/DECISIONS.md "Founder contact always one click away". Server
 * component, no interactivity beyond a plain <a>.
 *
 * Used to link straight to WhatsApp (the founder's personal number,
 * which doubles as his full-time-job work number) -- now links to
 * /contact instead, a form page whose submissions email
 * hello@ownlystories.com (forwarded, reply-to set to the visitor) so a
 * stranger reaching out from the landing page never sees that number.
 */
export function TopContactBar({
  text,
  cta,
  href,
}: {
  text: string;
  cta: string;
  href: string | null;
}) {
  if (!href) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] px-4 py-2 text-center text-sm">
      <span className="text-[rgb(var(--color-text-muted))]">{text}</span>
      <a
        href={href}
        className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-lagoon-600 px-3 py-0.5 font-medium text-white transition hover:bg-lagoon-700 active:bg-lagoon-800"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 4h16v13H7l-3 3V4Z" />
        </svg>
        {cta}
      </a>
    </div>
  );
}
