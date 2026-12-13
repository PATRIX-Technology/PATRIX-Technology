import Link from 'next/link';
import { getFoundingMemberStatusAction } from '@/lib/actions/founding-member';
import { Card, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { FoundingMemberWaitlistForm } from './FoundingMemberWaitlistForm';

/**
 * Public-facing Founding Member counter for signed-out visitors: real
 * remaining-spots count (via the public get_founding_member_status()
 * RPC), a sign-up CTA while spots remain, and the zero-AI-cost waitlist
 * once they're gone. The actual claim happens after sign-up, on the
 * family dashboard home (FoundingMemberClaimCard) -- claiming requires a
 * signed-in session either way, since it's tied to a specific tenant.
 */
export async function FoundingMemberCounter({ locale }: { locale: string }) {
  const status = await getFoundingMemberStatusAction();
  if ('error' in status) return null;

  return (
    <Card>
      <CardTitle>Founding Member launch offer</CardTitle>
      {status.isOpen ? (
        <>
          <p className="mt-2 text-sm text-ink-600">
            The first {status.cap} families to sign up get 1 free personalized story with their child&apos;s photo,
            plus {status.discountPercent}% off their first annual subscription.
          </p>
          <p className="mt-2 font-display text-2xl text-ink-900">{status.remaining} spots left</p>
          <div className="mt-4">
            <Link href={`/${locale}/family/sign-up`}>
              <Button size="lg">Claim your spot</Button>
            </Link>
          </div>
        </>
      ) : (
        <div className="mt-4">
          <FoundingMemberWaitlistForm />
        </div>
      )}
    </Card>
  );
}
