import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';
import { OwnerPartnersSection } from '@/components/dashboard/OwnerPartnersSection';
import { OwnerPartnerCodesSection } from '@/components/dashboard/OwnerPartnerCodesSection';
import {
  listPartnerApplicationsAction,
  listPartnersAction,
  listAllPartnerOrdersAction,
  listAllPartnerPayoutBatchesAction,
  listNurseryTenantsAction,
} from '@/lib/actions/owner-partners';
import { getPlatformFinanceConfigAction } from '@/lib/actions/owner-finance';

export default async function OwnerPartnersPage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const supabase = await createSupabaseServerClient();

  const { data: userData } = await supabase.auth.getUser();
  const { data: profile } = userData.user
    ? await supabase
        .from('profiles')
        .select('is_platform_owner')
        .eq('id', userData.user.id)
        .maybeSingle()
    : { data: null };

  if (!userData.user || !profile?.is_platform_owner) {
    redirect(`/${params.locale}/dashboard`);
  }

  const mfaGate = await getMfaStatus(supabase);
  if (mfaGate.status === 'needs_enrollment') {
    redirect(`/${params.locale}/owner/mfa-enroll`);
  }
  if (mfaGate.status === 'needs_challenge') {
    redirect(`/${params.locale}/owner/mfa-challenge`);
  }

  const [applications, partners, orders, batches, financeConfig, nurseryTenants] = await Promise.all([
    listPartnerApplicationsAction(),
    listPartnersAction(),
    listAllPartnerOrdersAction(),
    listAllPartnerPayoutBatchesAction(),
    getPlatformFinanceConfigAction(),
    listNurseryTenantsAction(),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={0} />

      <OwnerPartnersSection
        initialApplications={'applications' in applications ? applications.applications : []}
        initialPartners={'partners' in partners ? partners.partners : []}
        initialOrders={'orders' in orders ? orders.orders : []}
        initialBatches={'batches' in batches ? batches.batches : []}
        minPayoutAedMinor={
          'config' in financeConfig ? financeConfig.config.min_payout_aed_minor : 18400
        }
        initialNurseryTenants={'tenants' in nurseryTenants ? nurseryTenants.tenants : []}
      />

      <OwnerPartnerCodesSection />
    </div>
  );
}
