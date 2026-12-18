import type { SupabaseClient } from '@supabase/supabase-js';
import { createImageProvider } from '@/lib/providers/image/factory';
import { ImageGenerationError, SpendCapExceededError } from '@/lib/providers/image/ImageProvider';
import { errorMessage } from '@/lib/errors';
import type { StoryJob } from '@/types/database';

const STORAGE_BUCKET = 'story-assets';

/** Exponential backoff: 30s, 2m, 8m, 32m (base 4, cap at 4 attempts by default). */
export function backoffSeconds(attempt: number): number {
  return 30 * 4 ** Math.max(0, attempt - 1);
}

export interface WorkerRunResult {
  processed: number;
  succeeded: number;
  failed: number;
  retried: number;
}

/**
 * Processes as many due jobs as are queued, one at a time. Designed to be
 * invoked by a scheduled trigger (cron-hit API route, Supabase Edge
 * Function cron, or a long-running process in dev) rather than kept alive
 * as its own server — see docs/DECISIONS.md "Job queue implementation".
 *
 * deadlineMs bounds this call's own wall-clock time, independent of how
 * many jobs it claims or how many distinct stories they belong to. This
 * function is also invoked synchronously from a client-triggered Server
 * Action (kickStoryWorkerAction, called by AutoRefresh on every story
 * page load/poll) sharing Vercel's Hobby maxDuration=60 ceiling. A
 * wave's wall-clock time is only as fast as its slowest concurrent call,
 * so a big-enough backlog (or the API just running slow) can push the
 * whole invocation past 60s -- at which point Vercel kills the function
 * mid-response, and the browser that happened to trigger the kick sees
 * an uncaught AggregateError from the truncated stream and crashes,
 * even though the work it was killed doing may belong to a completely
 * different story than the one that user has open. Confirmed live via a
 * real end-to-end QA pass -- see docs/DECISIONS.md "Gemini request
 * timeout caps worker wave duration" for the full chain, including the
 * job-level evidence (several of one story's second-wave jobs sat
 * RUNNING for ~6 minutes, reclaimed with "worker was likely killed
 * mid-request", from exactly this). Checking the deadline between waves
 * caps the GATE before a wave starts; GeminiImageProvider's own
 * GEMINI_REQUEST_TIMEOUT_MS now caps each wave's actual duration once it
 * does start (previously unbounded — a real-vendor Gemini call had no
 * per-request timeout of its own, so one slow call could keep a wave
 * running well past this deadline check, which only runs BETWEEN waves,
 * not during one). deadlineMs itself is also kept comfortably below the
 * 60s ceiling (not half of it) precisely because that per-call cap
 * doesn't eliminate every other source of latency (claiming, the safety
 * check, the storage upload) stacking on top of it. Jobs claimed for a
 * wave that gets skipped (deadline already passed) or that still fails
 * mid-wave (the per-call timeout firing) stay RUNNING/retry and
 * self-heal via reclaim_stale_story_jobs / the normal backoff-retry path
 * on the next invocation — never left hanging indefinitely either way.
 */
export async function runWorkerOnce(
  supabase: SupabaseClient,
  maxJobs = 25,
  deadlineMs = 30_000,
): Promise<WorkerRunResult> {
  const deadline = Date.now() + deadlineMs;
  const result: WorkerRunResult = { processed: 0, succeeded: 0, failed: 0, retried: 0 };

  // A job that was claimed (RUNNING) but whose worker process got killed
  // mid-request (e.g. a Vercel function timeout during real Gemini
  // generation) would otherwise stay RUNNING forever — claim_next_story_job
  // only ever looks at QUEUED rows, so it's invisible to normal claiming.
  // Confirmed in production as the actual cause of stories that appeared
  // stuck showing only 2-3 pages generated. See
  // supabase/migrations/0020_reclaim_stale_story_jobs.sql.
  await supabase.rpc('reclaim_stale_story_jobs');

  // Claiming is a single atomic call (FOR UPDATE SKIP LOCKED — see
  // 0006_job_queue_functions.sql), so grab every available job up front,
  // then actually run them concurrently below. A story's pages used to
  // generate one at a time, so a 4-page story's wall-clock time was the
  // SUM of 4 real Gemini calls — easily enough to blow past Vercel's
  // function timeout on a paid image provider. Running them in parallel
  // instead bounds it to roughly the slowest single call.
  const jobs: StoryJob[] = [];
  for (let i = 0; i < maxJobs; i++) {
    const { data: job, error } = await supabase.rpc('claim_next_story_job');
    if (error) throw error;
    if (!job) break;
    jobs.push(job as StoryJob);
  }

  const { firstWave, secondWave } = await splitIntoWaves(supabase, jobs);

  // Two waves, not one flat Promise.all: a story's page 1 has to finish
  // and be marked GENERATED before pages 2+ start, or
  // fetchEarliestGeneratedPageImage() below finds nothing and every page
  // generates its illustration with no reference to keep the character
  // consistent — see docs/DECISIONS.md "Character consistency across a
  // story's pages" and "Two-wave job execution". Everything in a wave
  // still runs fully in parallel (across different stories, and
  // alongside RENDER_PDF jobs), so this only adds one extra Gemini
  // call's worth of latency to multi-page story creation, not a return
  // to the fully-sequential original.
  const record = (outcome: 'succeeded' | 'failed' | 'retried') => {
    result.processed++;
    if (outcome === 'succeeded') result.succeeded++;
    else if (outcome === 'failed') result.failed++;
    else result.retried++;
  };

  await runWaveWithDeadline(supabase, firstWave, deadline, record);
  if (secondWave.length > 0 && Date.now() < deadline) {
    await runWaveWithDeadline(supabase, secondWave, deadline, record);
  }

  return result;
}

/**
 * Runs one wave's jobs in parallel, same as a bare `Promise.all` — EXCEPT
 * this function itself is guaranteed to return by `deadline`, no matter
 * how slow any individual job turns out to be. Per-call timeouts
 * (GEMINI_REQUEST_TIMEOUT_MS, MODERATION_REQUEST_TIMEOUT_MS) bound each
 * *external* call this wave makes, which is necessary but was proven
 * live NOT sufficient on its own, twice: they bound each call this
 * codebase controls, but not every source of latency stacked on top of
 * them (claiming, other DB round-trips, Storage uploads), and a single
 * mistuned or newly-added slow call anywhere in the chain would
 * reintroduce the exact same crash. This is the actual backstop: it
 * makes runWorkerOnce's own wall-clock time provably bounded by
 * `deadline` regardless of what runs inside a job, which is what
 * decouples "is every external call fast enough" from "does the
 * customer's browser crash" — the real goal, not just a tighter version
 * of the same bet.
 *
 * `Promise.race` does not cancel the losing side: a wave that hits its
 * deadline leaves its still-in-flight job(s) running in the background
 * exactly as before — but critically, THIS function has already
 * returned a normal result to its own caller (kickStoryWorkerAction / the
 * cron route) by then, so whichever browser's AutoRefresh triggered this
 * invocation gets a clean, parseable response, never a stream Vercel's
 * platform truncates by killing the function mid-response (that
 * truncation, not any error this codebase throws, is what crashed the
 * browser both times this was reported — see docs/DECISIONS.md "Gemini
 * request timeout caps worker wave duration"). Whatever that abandoned
 * job was doing stays RUNNING and self-heals via
 * reclaim_stale_story_jobs on the very next invocation, same recovery
 * path as any other orphaned job.
 */
async function runWaveWithDeadline(
  supabase: SupabaseClient,
  wave: StoryJob[],
  deadline: number,
  record: (outcome: 'succeeded' | 'failed' | 'retried') => void,
): Promise<void> {
  if (wave.length === 0) return;

  const remainingMs = Math.max(0, deadline - Date.now());
  const allSettled = Promise.all(wave.map((job) => processJob(supabase, job))).then(
    (outcomes) => ({ timedOut: false as const, outcomes }),
  );
  const timeout = new Promise<{ timedOut: true }>((resolve) =>
    setTimeout(() => resolve({ timedOut: true }), remainingMs),
  );

  const result = await Promise.race([allSettled, timeout]);
  if (!result.timedOut) {
    result.outcomes.forEach(record);
  }
  // else: this wave's jobs stay RUNNING in the database and are picked
  // up by reclaim_stale_story_jobs on the next invocation — deliberately
  // not awaited further here, see this function's own docstring above.
}

/**
 * Splits claimed jobs into two execution waves: for each story, its
 * lowest-page-number GENERATE_PAGE_IMAGE job goes in the first wave and
 * every other page job for that story goes in the second; RENDER_PDF
 * jobs and any story with only one claimed page job are unaffected and
 * run in the first wave.
 */
async function splitIntoWaves(
  supabase: SupabaseClient,
  jobs: StoryJob[],
): Promise<{ firstWave: StoryJob[]; secondWave: StoryJob[] }> {
  const pageJobs = jobs.filter((job) => job.job_type === 'GENERATE_PAGE_IMAGE' && job.page_id);
  const otherJobs = jobs.filter((job) => !(job.job_type === 'GENERATE_PAGE_IMAGE' && job.page_id));

  if (pageJobs.length === 0) {
    return { firstWave: otherJobs, secondWave: [] };
  }

  const pageIds = pageJobs.map((job) => job.page_id as string);
  const { data: pages, error } = await supabase.from('story_pages').select('id, page_number').in('id', pageIds);
  if (error) throw error;
  const pageNumberById = new Map((pages ?? []).map((p) => [p.id as string, p.page_number as number]));

  const byStory = new Map<string, StoryJob[]>();
  for (const job of pageJobs) {
    const list = byStory.get(job.story_id) ?? [];
    list.push(job);
    byStory.set(job.story_id, list);
  }

  const firstWave: StoryJob[] = [...otherJobs];
  const secondWave: StoryJob[] = [];
  for (const storyJobs of byStory.values()) {
    const sorted = [...storyJobs].sort(
      (a, b) => (pageNumberById.get(a.page_id as string) ?? 0) - (pageNumberById.get(b.page_id as string) ?? 0),
    );
    firstWave.push(sorted[0]!);
    secondWave.push(...sorted.slice(1));
  }

  return { firstWave, secondWave };
}

async function processJob(
  supabase: SupabaseClient,
  job: StoryJob,
): Promise<'succeeded' | 'failed' | 'retried'> {
  try {
    if (job.job_type === 'GENERATE_PAGE_IMAGE') {
      await generatePageImage(supabase, job);
    } else if (job.job_type === 'RENDER_PDF') {
      await renderStoryPdf(supabase, job);
    }

    await supabase
      .from('story_jobs')
      .update({ status: 'SUCCEEDED', updated_at: new Date().toISOString() })
      .eq('id', job.id);
    return 'succeeded';
  } catch (error) {
    return handleJobFailure(supabase, job, error);
  }
}

async function handleJobFailure(
  supabase: SupabaseClient,
  job: StoryJob,
  error: unknown,
): Promise<'failed' | 'retried'> {
  const attempts = job.attempts + 1;
  const message = errorMessage(error);
  const retryable = error instanceof ImageGenerationError ? error.retryable : true;
  const isSpendCapped = error instanceof SpendCapExceededError;

  if (job.page_id) {
    await supabase
      .from('story_pages')
      .update({ attempts, last_error: message, image_status: 'FAILED' })
      .eq('id', job.page_id);
  }

  if (isSpendCapped || !retryable || attempts >= job.max_attempts) {
    await supabase
      .from('story_jobs')
      .update({ status: 'FAILED', attempts, last_error: message, updated_at: new Date().toISOString() })
      .eq('id', job.id);

    await supabase
      .from('stories')
      .update({ status: 'FAILED' })
      .eq('id', job.story_id);

    // A manual "regenerate this page" click reserves one of the tenant's
    // 1-2 allowed regenerations up front (regenerate_story_page bumps
    // regenerate_count the moment the job is queued, not once it
    // succeeds -- see migration 0055), so a terminal failure here means
    // the Gemini call never actually happened for the tenant. Refund it,
    // so a provider/network error never permanently burns one of a very
    // small, paid allowance for nothing. Never applies to an original
    // story-creation job -- is_regeneration is only ever true for a job
    // regenerate_story_page itself queued.
    if (job.job_type === 'GENERATE_PAGE_IMAGE' && job.is_regeneration && job.page_id) {
      await supabase.rpc('refund_page_regeneration', { target_page_id: job.page_id });
    }

    return 'failed';
  }

  const nextRetryAt = new Date(Date.now() + backoffSeconds(attempts) * 1000).toISOString();
  await supabase
    .from('story_jobs')
    .update({
      status: 'QUEUED',
      attempts,
      last_error: message,
      next_retry_at: nextRetryAt,
      updated_at: new Date().toISOString(),
    })
    .eq('id', job.id);

  return 'retried';
}

async function generatePageImage(supabase: SupabaseClient, job: StoryJob): Promise<void> {
  if (!job.page_id) throw new Error('GENERATE_PAGE_IMAGE job is missing page_id');

  const { data: page, error: pageError } = await supabase
    .from('story_pages')
    .select('*, stories!inner(tenant_id, status, child_id, avatar_config_snapshot, pronoun_snapshot, locale, bilingual)')
    .eq('id', job.page_id)
    .single();
  if (pageError) throw pageError;

  await supabase
    .from('story_pages')
    .update({ image_status: 'GENERATING' })
    .eq('id', job.page_id);

  const [referencePhoto, referenceImage] = await Promise.all([
    fetchChildReferencePhoto(supabase, page.stories.child_id),
    fetchEarliestGeneratedPageImage(supabase, job.story_id),
  ]);

  const provider = createImageProvider(supabase);
  const result = await provider.generate({
    tenantId: page.stories.tenant_id,
    storyId: job.story_id,
    pageId: job.page_id,
    prompt: page.image_prompt,
    avatarConfig: page.stories.avatar_config_snapshot ?? {},
    pronoun: page.stories.pronoun_snapshot,
    captionText: page.text,
    locale: page.stories.locale,
    bilingual: Boolean(page.stories.bilingual),
    ...(referencePhoto
      ? { referencePhotoBytes: referencePhoto.bytes, referencePhotoContentType: referencePhoto.contentType }
      : {}),
    ...(referenceImage
      ? { referenceImageBytes: referenceImage.bytes, referenceImageContentType: referenceImage.contentType }
      : {}),
  });

  const extension = result.contentType === 'image/svg+xml' ? 'svg' : 'png';
  const assetPath = `${page.stories.tenant_id}/stories/${job.story_id}/pages/${job.page_id}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(assetPath, result.bytes, { contentType: result.contentType, upsert: true });
  if (uploadError) throw uploadError;

  await supabase
    .from('story_pages')
    .update({
      image_status: 'GENERATED',
      image_asset_path: assetPath,
      provider: result.provider,
      cost_usd: result.costUsd,
    })
    .eq('id', job.page_id);

  const { count: remaining } = await supabase
    .from('story_pages')
    .select('id', { count: 'exact', head: true })
    .eq('story_id', job.story_id)
    .neq('image_status', 'GENERATED');

  if ((remaining ?? 0) === 0) {
    await supabase.from('stories').update({ status: 'NEEDS_REVIEW' }).eq('id', job.story_id);
  }
}

interface ReferenceAsset {
  bytes: Uint8Array;
  contentType: string;
}

/**
 * The child's uploaded photo, if photo personalisation was allowed and a
 * photo was uploaded — gated entirely at upload time (see
 * src/lib/actions/children.ts uploadChildPhotoAction), not re-checked
 * here: a populated photo_asset_path already means every condition in
 * isPhotoPersonalizationAllowed() was satisfied when it was written.
 */
async function fetchChildReferencePhoto(
  supabase: SupabaseClient,
  childId: string,
): Promise<ReferenceAsset | null> {
  const { data: child } = await supabase
    .from('children')
    .select('photo_asset_path')
    .eq('id', childId)
    .maybeSingle();
  if (!child?.photo_asset_path) return null;

  const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(child.photo_asset_path);
  if (error || !data) return null;

  return { bytes: new Uint8Array(await data.arrayBuffer()), contentType: data.type || 'image/jpeg' };
}

/** The earliest already-generated page in this story, used as a visual
 * reference so later pages keep the same illustrated character. */
async function fetchEarliestGeneratedPageImage(
  supabase: SupabaseClient,
  storyId: string,
): Promise<ReferenceAsset | null> {
  const { data: earliestPage } = await supabase
    .from('story_pages')
    .select('image_asset_path')
    .eq('story_id', storyId)
    .eq('image_status', 'GENERATED')
    .not('image_asset_path', 'is', null)
    .order('page_number', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!earliestPage?.image_asset_path) return null;

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .download(earliestPage.image_asset_path);
  if (error || !data) return null;

  return { bytes: new Uint8Array(await data.arrayBuffer()), contentType: data.type || 'image/png' };
}

async function renderStoryPdf(_supabase: SupabaseClient, _job: StoryJob): Promise<void> {
  // Implemented in src/lib/providers/pdf/render.ts and invoked from the
  // download-PDF API route directly (synchronous, since PDF rendering is
  // fast) — this job type is reserved for future async/batch PDF
  // rendering (e.g. bulk ZIP export of a whole class).
  throw new Error('RENDER_PDF job execution is not implemented as an async job yet.');
}
