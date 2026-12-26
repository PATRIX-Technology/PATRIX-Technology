import Link from 'next/link';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentPartnerContext, getMyPartnerApplicationStatus } from '@/lib/domain/partner-session';
import {
  getMyPartnerOrdersAction,
  getMyPartnerPayoutBatchesAction,
  getMyPartnerCustomersAction,
} from '@/lib/actions/partner-dashboard';
import { Card, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { PartnerDashboard } from '@/components/partner/PartnerDashboard';

export default async function PartnerPortalPage({ params }: { params: { locale: string } }) {
  const supabase = await createSupabaseServerClient();
  const { data: userData } = await supabase.auth.getUser();

  if (!userData.user) {
    return (
      <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
        <Card>
          <CardTitle>Ownly Partner Portal</CardTitle>
          <p className="mt-2 text-sm text-ink-600">
            Sign in to view your referral code and payouts, or apply if you&apos;re new.
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <Link href={`/${params.locale}/sign-in`}>
              <Button variant="secondary">Sign in</Button>
            </Link>
            <Link href={`/${params.locale}/partner/apply`}>
              <Button>Apply to be a partner</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const partner = await getCurrentPartnerContext(supabase);
  if (!partner) {
    const application = await getMyPartnerApplicationStatus(supabase);

    if (application?.status === 'pending') {
      return (
        <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
          <Card>
            <CardTitle>Application under review</CardTitle>
            <p className="mt-2 text-sm text-ink-600">
              We received your partner application on {new Date(application.createdAt).toLocaleDateString()}.
              We review every application by hand -- check back soon.
            </p>
          </Card>
        </div>
      );
    }

    if (application?.status === 'rejected') {
      return (
        <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
          <Card>
            <CardTitle>Application not approved</CardTitle>
            <p className="mt-2 text-sm text-ink-600">
              {application.rejectionReason ?? 'Your partner application was not approved this time.'}
            </p>
            <div className="mt-4">
              <Link href={`/${params.locale}/partner/apply`}>
                <Button variant="secondary">Apply again</Button>
              </Link>
            </div>
          </Card>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
        <Card>
          <CardTitle>Become an Ownly Partner</CardTitle>
          <p className="mt-2 text-sm text-ink-600">
            Earn 12% commission on every new subscriber or Single Story purchase you refer, and 6% on
            every renewal.
          </p>
          <div className="mt-4">
            <Link href={`/${params.locale}/partner/apply`}>
              <Button>Apply now</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (partner.status === 'paused') {
    return (
      <div className="mx-auto max-w-lg space-y-6 p-6 text-center md:p-10">
        <Card>
          <CardTitle>Partner account paused</CardTitle>
          <p className="mt-2 text-sm text-ink-600">
            Your partner account is currently paused. Contact Ownly if you believe this is a mistake.
          </p>
        </Card>
      </div>
    );
  }

  const [ordersResult, batchesResult, customersResult] = await Promise.all([
    getMyPartnerOrdersAction(),
    getMyPartnerPayoutBatchesAction(),
    getMyPartnerCustomersAction(),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <h1 className="font-display text-2xl text-ink-900">Partner dashboard</h1>
      <PartnerDashboard
        partner={partner}
        orders={'orders' in ordersResult ? ordersResult.orders : []}
        batches={'batches' in batchesResult ? batchesResult.batches : []}
        customers={'customers' in customersResult ? customersResult.customers : []}
      />
    </div>
  );
}
