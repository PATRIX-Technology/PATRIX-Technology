import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/Button';
import { signOutAction } from '@/lib/actions/auth';

// Nursery sign-up requires manual approval before any access -- see
// docs/DECISIONS.md "Nursery sign-up requires manual approval before any
// access". Replaces the entire dashboard shell (not just a banner) for a
// tenant whose subscription is still 'pending_approval', since nothing in
// the dashboard is actually usable yet.
export function PendingApprovalScreen({
  locale,
  whatsappHref,
  labels,
}: {
  locale: string;
  whatsappHref: string | null;
  labels: {
    title: string;
    body: string;
    contactCta: string;
    signOut: string;
  };
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[rgb(var(--color-surface))] px-6 py-16 text-center">
      <Logo size={48} />
      <div className="max-w-md space-y-3">
        <h1 className="font-display text-2xl text-ink-900">{labels.title}</h1>
        <p className="text-sm text-ink-600">{labels.body}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {whatsappHref && (
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
            <Button variant="primary">{labels.contactCta}</Button>
          </a>
        )}
        <form action={signOutAction.bind(null, locale)}>
          <button type="submit" className="focus-ring text-sm font-medium text-coral-600">
            {labels.signOut}
          </button>
        </form>
      </div>
    </div>
  );
}
