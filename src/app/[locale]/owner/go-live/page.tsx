import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';
import { OwnerGoLiveSection } from '@/components/dashboard/OwnerGoLiveSection';
import { LaunchAnnouncementEmailControl } from '@/components/dashboard/LaunchAnnouncementEmailControl';
import { listGoLiveChecklistItemsAction } from '@/lib/actions/go-live-checklist';
import { getLaunchAnnouncementEmailRecipientsAction } from '@/lib/actions/owner-launch-announcement';

export default async function OwnerGoLivePage(props: { params: Promise<{ locale: string }> }) {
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

  const t = await getTranslations({ locale: params.locale, namespace: 'ownerGoLive' });
  const [result, launchEmailRecipients] = await Promise.all([
    listGoLiveChecklistItemsAction(),
    getLaunchAnnouncementEmailRecipientsAction(),
  ]);
  const items = 'items' in result ? result.items : [];

  const launchEmailPendingCount =
    'recipients' in launchEmailRecipients
      ? launchEmailRecipients.recipients.filter((r) => !r.alreadySubscribed && !r.alreadySent).length
      : 0;
  const launchEmailAlreadySentCount =
    'recipients' in launchEmailRecipients
      ? launchEmailRecipients.recipients.filter((r) => r.alreadySent).length
      : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={0} />

      <div>
        <h2 className="font-display text-xl text-ink-900">{t('title')}</h2>
        <p className="mt-1 text-sm text-ink-500">{t('subtitle')}</p>
      </div>

      <LaunchAnnouncementEmailControl
        pendingCount={launchEmailPendingCount}
        alreadySentCount={launchEmailAlreadySentCount}
      />

      <OwnerGoLiveSection initialItems={items} />
    </div>
  );
}
