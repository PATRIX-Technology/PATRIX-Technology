import { use } from 'react';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/Card';
import { HomeLink } from '@/components/brand/HomeLink';
import { Logo } from '@/components/brand/Logo';

// Public page, reachable signed-out -- it's linked from the /partner/apply
// checkbox before an applicant has any account at all. Same Card +
// sections-array pattern as /legal/page.tsx, just a single document
// instead of a tabbed set, since there's only one document here.
export default function PartnerTermsPage(props: { params: Promise<{ locale: string }> }) {
  const params = use(props.params);
  const t = useTranslations('partnerTerms');

  return (
    <main className="min-h-screen px-4 py-12">
      <div className="mx-auto max-w-3xl">
        <HomeLink
          locale={params.locale}
          className="focus-ring mb-8 inline-flex items-center gap-2.5 font-display text-lg text-ink-900"
        >
          <Logo size={24} />
          <span>{t('title')}</span>
        </HomeLink>

        <p className="mb-2 text-ink-600">{t('intro')}</p>
        <p className="mb-8 text-sm text-ink-500">{t('lastUpdated')}</p>

        <Card>
          <div className="space-y-6">
            {t.raw('sections').map((section: { heading: string; body: string }) => (
              <section key={section.heading}>
                <h2 className="mb-1.5 font-display text-base text-ink-900">{section.heading}</h2>
                <p className="text-sm leading-relaxed text-ink-600">{section.body}</p>
              </section>
            ))}
          </div>
        </Card>
      </div>
    </main>
  );
}
