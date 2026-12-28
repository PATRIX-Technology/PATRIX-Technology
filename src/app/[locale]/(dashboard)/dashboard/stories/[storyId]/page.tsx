import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { getSignedAssetUrls } from '@/lib/domain/storage';
import { regenerationCapForSubscriptionStatus } from '@/lib/domain/stories';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ApprovalActions } from '@/components/stories/ApprovalActions';
import { RegeneratePageButton } from '@/components/stories/RegeneratePageButton';
import { DownloadButton } from '@/components/stories/DownloadButton';
import { PrintOrderDialog } from '@/components/stories/PrintOrderDialog';
import type { StoryStatus } from '@/types/database';

export default async function StoryDetailPage(props: {
  params: Promise<{ locale: string; storyId: string }>;
}) {
  const params = await props.params;
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  const t = await getTranslations('stories');
  if (!context) return null;

  // children!stories_child_id_fkey disambiguates the embed: migration 0030
  // added a second FK from stories to children (the composite
  // stories_child_tenant_fkey, for cross-tenant integrity), so PostgREST
  // can no longer infer a single relationship on its own. Left as a bare
  // `children(...)` embed, this query silently errors ("more than one
  // relationship was found") -- and since the error here is discarded,
  // `story` comes back undefined and this page 404s. That broke viewing
  // ANY story (detail page, list page, PDF render -- see the same fix in
  // story-pdf.ts and stories/page.tsx) for every tenant, not just this
  // story, ever since 0030 shipped. Found via a live end-to-end QA pass.
  const { data: story } = await supabase
    .from('stories')
    .select('*, children!stories_child_id_fkey(first_name, arabic_first_name)')
    .eq('id', params.storyId)
    .eq('tenant_id', context.tenantId)
    .maybeSingle();
  if (!story) notFound();

  // This page used to call runWorkerOnce (real Gemini image generation)
  // synchronously during its own render, on every load AND on every
  // 4-second poll while anything was still generating -- up to 10 real
  // Gemini calls per tick. That repeatedly re-exposed this page to
  // Vercel's 60-second function ceiling (see docs/DECISIONS.md
  // "maxDuration must not exceed the Hobby ceiling"): a real, multi-page
  // story generating in Arabic hit it and crashed the whole page with no
  // usable error. Fixed by no longer doing any generation work here at
  // all -- this page is now a plain read of current DB state.
  // GenerationProgressBanner (mounted once at the dashboard layout level,
  // see (dashboard)/layout.tsx) drives generation forward itself, from
  // client-side JS, via kickStoryWorkerAction, and calls router.refresh()
  // whenever anything is in progress for this tenant -- which re-renders
  // whichever dashboard page is currently open, this one included. This
  // page used to also mount its own AutoRefresh with an identical 4-second
  // kick+refresh loop, independent of and unsynchronized with the banner's
  // -- two separate timers both hammering kickStoryWorkerAction and
  // router.refresh() concurrently on this exact page for as long as a
  // story was generating. That redundancy was removed after live crash
  // reports on this page (Minified React error #482 and "Cannot read
  // properties of null (reading 'get')", both from Next.js's own
  // shared/framework chunks, not application code) pointed at a router-
  // level race rather than anything specific to this page's own
  // rendering -- see docs/DECISIONS.md "Remove duplicate client-side
  // polling loop on the story detail page". /api/cron/worker (every 5
  // minutes) remains the fallback for when nobody has any dashboard page
  // open at all.
  const { data: pages } = await supabase
    .from('story_pages')
    .select('*')
    .eq('story_id', story.id)
    .order('page_number');

  // The regeneration allowance is shared across the whole story now, not
  // per page -- see docs/DECISIONS.md "Regeneration limit: once per
  // story, not per page" -- and tiered by the tenant's subscription
  // status (see "Tiered regeneration cap: 2 for paid, 1 for free/pilot").
  // Every page's button shows the same remaining count, computed from
  // every page's regenerate_count summed together.
  const { data: subscription } = await supabase
    .from('subscriptions')
    .select('status')
    .eq('tenant_id', context.tenantId)
    .maybeSingle();
  const regenerationCap = regenerationCapForSubscriptionStatus(subscription?.status);
  const storyRegenerationsUsed = (pages ?? []).reduce((sum, p) => sum + p.regenerate_count, 0);
  const storyRegenerationsRemaining = Math.max(0, regenerationCap - storyRegenerationsUsed);

  // The story's own title/synopsis are never stored on the row itself —
  // only the per-page text is baked in at creation time (see
  // docs/DECISIONS.md) — so the title is read fresh from the live
  // template every time, by (theme_key, locale). This also means a
  // template title fix (like the Arabic gender-agreement one) is
  // reflected immediately on every existing story, with no resync
  // needed for titles specifically.
  const { data: templateRow } = await supabase
    .from('story_theme_templates')
    .select('title')
    .eq('theme_key', story.theme_key)
    .eq('locale', story.locale)
    .maybeSingle();

  const assetPaths = (pages ?? [])
    .map((p) => p.image_asset_path)
    .filter((p): p is string => Boolean(p));
  const signedUrls = await getSignedAssetUrls(supabase, assetPaths);

  const allGenerated = (pages ?? []).every((p) => p.image_status === 'GENERATED');
  // A freshly created page starts life as PENDING and is only ever moved
  // straight to GENERATING once a worker actually claims its job -- there
  // is no step that sets image_status to QUEUED (only the underlying
  // story_jobs row is QUEUED). Checking only for QUEUED/GENERATING here
  // meant a brand new story, opened only by the person who just created
  // it, never activated AutoRefresh at all: nothing ever called
  // kickStoryWorkerAction for it, so it sat untouched until the
  // best-effort cron (every 5 minutes, sometimes hours late) happened to
  // reach it -- this is what actually left the two Lara stories stuck at
  // PENDING/0 attempts for hours. Any status short of a terminal one
  // needs the poll running.
  const stillGenerating = (pages ?? []).some(
    (p) => p.image_status !== 'GENERATED' && p.image_status !== 'FAILED',
  );
  const child = story.children as unknown as {
    first_name: string;
    arabic_first_name: string | null;
  } | null;
  // Same rule as story creation: an Arabic story shows the Arabic name,
  // never the Latin one, and vice versa — see docs/DECISIONS.md "Arabic
  // name is required, not a silent fallback".
  const childName =
    (story.locale === 'ar' ? child?.arabic_first_name : child?.first_name) ??
    child?.first_name ??
    'Unknown';
  const storyTitle = templateRow?.title ?? story.theme_key.replace(/_/g, ' ');
  const status = story.status as StoryStatus;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl text-ink-900">
            {childName} — {storyTitle}
          </h1>
          <Badge tone="info" className="mt-2">
            {t(`status.${status}`)}
          </Badge>
          {stillGenerating && <p className="mt-2 text-sm text-ink-500">{t('generationNote')}</p>}
          <p className="mt-2 text-xs text-ink-500">
            {t('pageCountNote', {
              interior: (pages ?? []).length,
              total: (pages ?? []).length + 2,
            })}
          </p>
        </div>
        {status === 'APPROVED' && (
          <div className="flex gap-2">
            <DownloadButton
              href={`/api/stories/${story.id}/pdf`}
              fallbackFileName={`${childName}-${story.theme_key}.pdf`}
              failedTitle={t('downloadFailedTitle')}
              failedBody={t('downloadFailedBody')}
            >
              {t('downloadPdf')}
            </DownloadButton>
            {context.tenantType === 'nursery' && (
              <PrintOrderDialog storyId={story.id} tenantType={context.tenantType} />
            )}
            {/* Upsell nudge right at the moment of highest intent -- they
                just finished and are downloading their (likely free-trial)
                story. Family only: nursery billing is a separate B2B sales
                motion, untouched here. Hidden for an already-active paying
                subscriber, for whom "subscribe" makes no sense. Links to
                dashboard home, where PlanClaimCard (or BillingSection, once
                FEATURE_BILLING is live) actually lives. */}
            {context.tenantType === 'family' && subscription?.status !== 'active' && (
              <Link href={`/${params.locale}/dashboard`}>
                <Button variant="secondary" size="md">
                  {t('subscribeCta')}
                </Button>
              </Link>
            )}
          </div>
        )}
      </div>

      {(status === 'NEEDS_REVIEW' || status === 'GENERATED') && (
        <Card>
          <CardTitle>{t('reviewApproveTitle')}</CardTitle>
          <div className="mt-4">
            <ApprovalActions locale={params.locale} storyId={story.id} canApprove={allGenerated} />
          </div>
        </Card>
      )}

      <div className="space-y-4">
        {(pages ?? []).map((page) => (
          <Card key={page.id} className="flex flex-col gap-4 sm:flex-row">
            <div className="flex h-40 w-40 shrink-0 items-center justify-center overflow-hidden rounded-xl2 bg-ink-50">
              {page.image_asset_path && signedUrls[page.image_asset_path] ? (
                <img
                  src={signedUrls[page.image_asset_path]}
                  alt={`Page ${page.page_number}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-xs text-ink-400">{page.image_status}</span>
              )}
            </div>
            <div className="flex-1">
              <p className="mb-2 text-sm font-medium text-ink-500">
                {t('pageLabel', { number: page.page_number })}
              </p>
              <div className="mb-3">
                <p className="text-ink-800">{page.text}</p>
                {story.bilingual && page.text_ar && (
                  <p dir="rtl" className="mt-1 text-ink-800">
                    {page.text_ar}
                  </p>
                )}
              </div>
              <Badge tone={page.image_status === 'GENERATED' ? 'success' : 'warning'}>
                {page.image_status}
              </Badge>
              {/* Never show the raw last_error text here -- it can carry
                  internal detail never meant for a nursery/family to see
                  (vendor names, moderation-rejection reasoning, etc., see
                  src/lib/providers/image/safety.ts). A generic retry prompt
                  is all any tenant user needs; the real reason stays in the
                  database for the founder to check directly if a pattern of
                  failures needs investigating. See docs/DECISIONS.md
                  "Generation failure reasons stay internal, never
                  customer-facing". */}
              {page.image_status === 'FAILED' && (
                <p className="mt-2 text-xs text-coral-600">{t('pageGenerationFailedGeneric')}</p>
              )}
              {status !== 'APPROVED' && (
                <div className="mt-3">
                  <RegeneratePageButton
                    locale={params.locale}
                    storyId={story.id}
                    pageId={page.id}
                    remaining={storyRegenerationsRemaining}
                    cap={regenerationCap}
                  />
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
