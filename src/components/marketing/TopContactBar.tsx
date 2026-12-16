/**
 * Slim WhatsApp contact bar shown at the top of both the public landing
 * page and the signed-in dashboard ("home" for existing users) -- see
 * docs/DECISIONS.md "Founder contact always one click away". Server
 * component, no interactivity beyond a plain <a href="https://wa.me/...">.
 */
export function TopContactBar({
  text,
  whatsappCta,
  whatsappHref,
}: {
  text: string;
  whatsappCta: string;
  whatsappHref: string | null;
}) {
  if (!whatsappHref) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] px-4 py-2 text-center text-sm">
      <span className="text-[rgb(var(--color-text-muted))]">{text}</span>
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-lagoon-600 px-3 py-0.5 font-medium text-white transition hover:bg-lagoon-700 active:bg-lagoon-800"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.74.46 3.43 1.32 4.92L2 22l5.29-1.39a9.9 9.9 0 0 0 4.75 1.21h.01c5.46 0 9.9-4.45 9.9-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 1.67c2.21 0 4.29.86 5.85 2.42a8.23 8.23 0 0 1 2.43 5.82c0 4.55-3.71 8.25-8.27 8.25a8.3 8.3 0 0 1-4.21-1.15l-.3-.18-3.14.82.84-3.06-.2-.31a8.2 8.2 0 0 1-1.26-4.37c0-4.55 3.71-8.24 8.26-8.24Zm-4.5 4.52c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2s.86 2.32.98 2.48c.12.16 1.66 2.65 4.11 3.6 2.03.8 2.44.64 2.88.6.44-.04 1.42-.58 1.62-1.14.2-.56.2-1.04.14-1.14-.06-.1-.22-.16-.46-.28-.24-.12-1.42-.7-1.64-.78-.22-.08-.38-.12-.54.12-.16.24-.62.78-.76.94-.14.16-.28.18-.52.06-.24-.12-1.01-.37-1.92-1.18-.71-.63-1.19-1.41-1.33-1.65-.14-.24-.01-.37.11-.49.11-.11.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.3-.74-1.78-.19-.46-.39-.4-.54-.41h-.3Z" />
        </svg>
        {whatsappCta}
      </a>
    </div>
  );
}
