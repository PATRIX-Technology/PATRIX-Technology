import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';
import { OwnerAiUsageSection } from '@/components/dashboard/OwnerAiUsageSection';
import {
  getGlobalSpendCapAction,
  getRecentImageJobSummaryAction,
  getGeminiPaidCreditsSummaryAction,
} from '@/lib/actions/owner-ai-spend';

export default async function OwnerAiUsagePage(props: { params: Promise<{ locale: string }> }) {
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

  const t = await getTranslations({ locale: params.locale, namespace: 'ownerAiUsage' });
  const [capResult, jobSummaryResult, paidCreditsResult] = await Promise.all([
    getGlobalSpendCapAction(),
    getRecentImageJobSummaryAction(),
    getGeminiPaidCreditsSummaryAction(),
  ]);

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

      <OwnerAiUsageSection
        locale={params.locale}
        initialCap={'cap' in capResult ? capResult.cap : null}
        initialJobSummary={'summary' in jobSummaryResult ? jobSummaryResult.summary : null}
        initialPaidCredits={'summary' in paidCreditsResult ? paidCreditsResult.summary : null}
      />
    </div>
  );
}
