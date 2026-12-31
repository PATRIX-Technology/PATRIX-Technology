import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';
import { OwnerFinanceSection } from '@/components/dashboard/OwnerFinanceSection';
import { OwnerAiSpendCapSection } from '@/components/dashboard/OwnerAiSpendCapSection';
import {
  getPlatformFinanceConfigAction,
  listOwnerExpensesAction,
  listSadaqahLedgerAction,
  getMonthlyPnlAction,
  listAllOrdersAction,
  applyMonthlyExpenseTemplatesAction,
  getMonthlyPnlReportAction,
  listMonthlyExpenseTemplatesAction,
  listMonthlyRevenueEntriesAction,
  getCorporateTaxSettingsAction,
  getBreakEvenEstimateAction,
} from '@/lib/actions/owner-finance';
import { getGlobalSpendCapAction } from '@/lib/actions/owner-ai-spend';

export default async function OwnerFinancePage(props: { params: Promise<{ locale: string }> }) {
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

  const currentMonthStart = new Date();
  currentMonthStart.setUTCDate(1);
  const currentMonthStr = currentMonthStart.toISOString().slice(0, 10);
  await applyMonthlyExpenseTemplatesAction(currentMonthStr);

  const [
    configResult,
    expensesResult,
    sadaqahResult,
    pnlResult,
    allOrdersResult,
    monthlyReportResult,
    templatesResult,
    revenueEntriesResult,
  ] = await Promise.all([
    getPlatformFinanceConfigAction(),
    listOwnerExpensesAction(),
    listSadaqahLedgerAction(),
    getMonthlyPnlAction(),
    listAllOrdersAction(),
    getMonthlyPnlReportAction(currentMonthStr),
    listMonthlyExpenseTemplatesAction(),
    listMonthlyRevenueEntriesAction(),
  ]);
  const [spendCapResult, corporateTaxSettingsResult, breakEvenResult] = await Promise.all([
    getGlobalSpendCapAction(),
    getCorporateTaxSettingsAction(),
    getBreakEvenEstimateAction(),
  ]);

  if ('error' in configResult) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-10">
        <p className="text-sm text-coral-600">
          Could not load finance config: {configResult.error}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={0} />

      <OwnerAiSpendCapSection initialCap={'cap' in spendCapResult ? spendCapResult.cap : null} />

      <OwnerFinanceSection
        initialConfig={configResult.config}
        initialExpenses={'expenses' in expensesResult ? expensesResult.expenses : []}
        initialSadaqah={'entries' in sadaqahResult ? sadaqahResult.entries : []}
        initialPnl={'summary' in pnlResult ? pnlResult.summary : null}
        initialAllOrders={'orders' in allOrdersResult ? allOrdersResult.orders : []}
        initialReportMonth={currentMonthStr}
        initialMonthlyReport={'report' in monthlyReportResult ? monthlyReportResult.report : null}
        initialMonthlyExpenseTemplates={
          'templates' in templatesResult ? templatesResult.templates : []
        }
        initialMonthlyRevenueEntries={
          'entries' in revenueEntriesResult
            ? revenueEntriesResult.entries.filter((e) => e.month === currentMonthStr)
            : []
        }
        initialCorporateTaxSettings={
          'settings' in corporateTaxSettingsResult ? corporateTaxSettingsResult.settings : null
        }
        initialBreakEven={'estimate' in breakEvenResult ? breakEvenResult.estimate : null}
      />
    </div>
  );
}
