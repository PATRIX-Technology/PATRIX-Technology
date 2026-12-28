import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { getMfaStatus } from '@/lib/domain/mfa';
import { getSignedAssetUrl } from '@/lib/domain/storage';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { SettingsForm } from '@/components/dashboard/SettingsForm';
import { LogoUpload } from '@/components/dashboard/LogoUpload';
import { ChangePasswordForm } from '@/components/dashboard/ChangePasswordForm';
import { PhotoPersonalizationToggle } from '@/components/dashboard/PhotoPersonalizationToggle';
import { flags } from '@/lib/flags';

export default async function SettingsPage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return null;

  const t = await getTranslations('dashboard.settings');
  const tSecurity = await getTranslations('dashboard.security');

  const { data: tenant } = await supabase
    .from('tenants')
    .select('*')
    .eq('id', context.tenantId)
    .single();

  const [{ data: userData }, mfaStatus] = await Promise.all([
    supabase.auth.getUser(),
    getMfaStatus(supabase),
  ]);
  // A phone-only account (see docs/DECISIONS.md "Phone sign-in") has no
  // password at all, so there's nothing for ChangePasswordForm to change.
  const hasPasswordIdentity = Boolean(
    userData.user?.identities?.some((identity) => identity.provider === 'email'),
  );
  // By the time a page under (dashboard) renders at all, a 'needs_challenge'
  // status has already been redirected to /mfa/challenge by the layout — see
  // docs/DECISIONS.md "Optional-but-recommended MFA for regular users" — so
  // the only two statuses reachable here are 'ok' (enrolled) and
  // 'needs_enrollment' (never enrolled, which is fine, it's optional).
  const mfaEnabled = mfaStatus.status === 'ok';

  const logoUrl = tenant.logo_asset_path
    ? await getSignedAssetUrl(supabase, tenant.logo_asset_path)
    : null;

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl text-ink-900">{t('title')}</h1>
      <Card>
        <CardTitle>
          {context.tenantType === 'nursery' ? t('orgBranding') : t('familySettings')}
        </CardTitle>
        <div className="mt-4 flex flex-col gap-6">
          <SettingsForm locale={params.locale} tenant={tenant} tenantType={context.tenantType} />
          {context.tenantType === 'nursery' && (
            <LogoUpload
              locale={params.locale}
              hasLogo={Boolean(tenant.logo_asset_path)}
              logoUrl={logoUrl}
            />
          )}
        </div>
      </Card>
      {context.tenantType === 'nursery' &&
        flags.photoPersonalization &&
        flags.photoPersonalizationLegalReviewComplete && (
          <Card>
            <CardTitle>{t('photoPersonalizationTitle')}</CardTitle>
            <p className="mt-2 max-w-xl text-sm text-ink-600">{t('photoPersonalizationBody')}</p>
            <div className="mt-4">
              <PhotoPersonalizationToggle
                locale={params.locale}
                optedIn={Boolean(tenant.photo_personalization_opt_in)}
              />
            </div>
          </Card>
        )}
      <Card>
        <CardTitle>{tSecurity('title')}</CardTitle>
        <div className="mt-4 flex flex-col gap-6">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium text-ink-700">{tSecurity('twoFactorLabel')}</p>
              <Badge tone={mfaEnabled ? 'success' : 'warning'}>
                {mfaEnabled ? tSecurity('statusOn') : tSecurity('statusRecommended')}
              </Badge>
            </div>
            <p className="mt-1 max-w-xl text-sm text-ink-600">
              {mfaEnabled ? tSecurity('enabledDescription') : tSecurity('disabledDescription')}
            </p>
            {!mfaEnabled && (
              <Link
                href={`/${params.locale}/mfa/enroll`}
                className="focus-ring mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-lagoon-600 px-3 py-1.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-lagoon-700 active:bg-lagoon-800"
              >
                {tSecurity('enableButton')}
              </Link>
            )}
          </div>
          {hasPasswordIdentity && (
            <div>
              <p className="mb-1 text-sm font-medium text-ink-700">
                {tSecurity('changePasswordHeading')}
              </p>
              <div className="mt-3">
                <ChangePasswordForm />
              </div>
            </div>
          )}
        </div>
      </Card>
      <Card>
        <CardTitle>{t('privacyTitle')}</CardTitle>
        <p className="mt-2 max-w-xl text-sm text-ink-600">{t('privacyBody')}</p>
        <Link
          href={`/${params.locale}/legal?tab=privacy`}
          className="focus-ring mt-3 inline-block text-sm font-medium text-lagoon-600 hover:text-lagoon-500"
        >
          {t('privacyFullPolicyLink')}
        </Link>
      </Card>
    </div>
  );
}
