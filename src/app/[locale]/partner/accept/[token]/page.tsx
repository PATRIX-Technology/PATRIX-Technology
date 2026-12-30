import { getTranslations } from 'next-intl/server';
import { getPartnerInviteInfo } from '@/lib/actions/partner-invites-public';
import { Card } from '@/components/ui/Card';
import { AcceptPartnerInviteForm } from '@/components/partner/AcceptPartnerInviteForm';

export default async function PartnerAcceptInvitePage(props: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const params = await props.params;
  const t = await getTranslations('partnerAccept');
  const info = await getPartnerInviteInfo(params.token);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[rgb(var(--color-surface))] px-4 py-12">
      <Card className="w-full max-w-md">
        {!info.found ? (
          <p className="text-ink-600">{t('invalidOrExpired')}</p>
        ) : info.status !== 'pending' ? (
          <p className="text-ink-600">{t('alreadyUsed')}</p>
        ) : (
          <>
            <h1 className="mb-2 font-display text-2xl text-ink-900">{t('title')}</h1>
            <p className="mb-6 text-sm text-ink-600">
              {t('body', { referralCode: info.referralCode ?? '' })}
            </p>
            <AcceptPartnerInviteForm
              locale={params.locale}
              token={params.token}
              email={info.email ?? ''}
            />
          </>
        )}
      </Card>
    </main>
  );
}
