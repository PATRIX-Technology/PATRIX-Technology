'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { getCurrentTenantContext } from '@/lib/domain/session';
import { ChildFormSchema, parseChildrenCsv, sniffImageMimeType, MAX_CSV_IMPORT_ROWS } from '@/lib/domain/children';
import { DEFAULT_AVATAR_CONFIG } from '@/lib/domain/avatar';
import { buildConsentScope, generateConsentToken, generateConsentCode } from '@/lib/domain/consent';
import { deleteChildCascade, deleteStoryAssetsForChild, deleteChildPhoto } from '@/lib/domain/deletion';
import { flags } from '@/lib/flags';
import { STORY_ASSETS_BUCKET } from '@/lib/domain/storage';
import { normalizePhoneNumber } from '@/lib/domain/phone';
import type { ActionResult } from './auth';

export async function addChildAction(locale: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Not signed in.' };

  let avatarConfig: unknown = DEFAULT_AVATAR_CONFIG;
  const avatarConfigRaw = formData.get('avatarConfig');
  if (typeof avatarConfigRaw === 'string' && avatarConfigRaw.length > 0) {
    try {
      avatarConfig = JSON.parse(avatarConfigRaw);
    } catch {
      // fall back to the default below via schema validation
    }
  }

  const parsed = ChildFormSchema.safeParse({
    firstName: formData.get('firstName'),
    lastName: formData.get('lastName') || undefined,
    arabicFirstName: formData.get('arabicFirstName') || undefined,
    arabicLastName: formData.get('arabicLastName') || undefined,
    pronoun: formData.get('pronoun'),
    nationality: formData.get('nationality'),
    className: formData.get('className') || undefined,
    preferredLanguage: formData.get('preferredLanguage'),
    bilingualStories: formData.get('bilingualStories') === 'on',
    avatarConfig,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input.' };
  }

  const { error } = await supabase.from('children').insert({
    tenant_id: context.tenantId,
    first_name: parsed.data.firstName,
    last_name: parsed.data.lastName || null,
    arabic_first_name: parsed.data.arabicFirstName || null,
    arabic_last_name: parsed.data.arabicLastName || null,
    pronoun: parsed.data.pronoun,
    nationality: parsed.data.nationality,
    class_name: parsed.data.className || null,
    preferred_language: parsed.data.preferredLanguage,
    bilingual_stories: parsed.data.bilingualStories,
    avatar_config: parsed.data.avatarConfig,
    created_by: context.userId,
  });
  if (error) return { error: error.message };

  revalidatePath(`/${locale}/dashboard/children`);
  return {};
}

/**
 * Updates a child's editable profile fields (names, pronoun, class,
 * preferred language, avatar) — everything the add-child form collects,
 * minus fields with their own dedicated flows (consent, photo).
 */
export async function updateChildAction(
  locale: string,
  childId: string,
  formData: FormData,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Not signed in.' };

  let avatarConfig: unknown = DEFAULT_AVATAR_CONFIG;
  const avatarConfigRaw = formData.get('avatarConfig');
  if (typeof avatarConfigRaw === 'string' && avatarConfigRaw.length > 0) {
    try {
      avatarConfig = JSON.parse(avatarConfigRaw);
    } catch {
      // fall back to the default below via schema validation
    }
  }

  const parsed = ChildFormSchema.safeParse({
    firstName: formData.get('firstName'),
    lastName: formData.get('lastName') || undefined,
    arabicFirstName: formData.get('arabicFirstName') || undefined,
    arabicLastName: formData.get('arabicLastName') || undefined,
    pronoun: formData.get('pronoun'),
    nationality: formData.get('nationality'),
    className: formData.get('className') || undefined,
    preferredLanguage: formData.get('preferredLanguage'),
    bilingualStories: formData.get('bilingualStories') === 'on',
    avatarConfig,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input.' };
  }

  const { error } = await supabase
    .from('children')
    .update({
      first_name: parsed.data.firstName,
      last_name: parsed.data.lastName || null,
      arabic_first_name: parsed.data.arabicFirstName || null,
      arabic_last_name: parsed.data.arabicLastName || null,
      pronoun: parsed.data.pronoun,
      nationality: parsed.data.nationality,
      class_name: parsed.data.className || null,
      preferred_language: parsed.data.preferredLanguage,
      bilingual_stories: parsed.data.bilingualStories,
      avatar_config: parsed.data.avatarConfig,
    })
    .eq('id', childId)
    .eq('tenant_id', context.tenantId);
  if (error) return { error: error.message };

  revalidatePath(`/${locale}/dashboard/children`);
  revalidatePath(`/${locale}/dashboard/children/${childId}`);
  return {};
}

export interface ImportCsvResult extends ActionResult {
  imported?: number;
  rowErrors?: { row: number; errors: string[] }[];
}

const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2MB -- comfortably more than MAX_CSV_IMPORT_ROWS' worth of plain-text rows

export async function importChildrenCsvAction(locale: string, formData: FormData): Promise<ImportCsvResult> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Not signed in.' };

  const file = formData.get('file');
  if (!(file instanceof File)) return { error: 'No file uploaded.' };
  if (file.size > MAX_CSV_BYTES) {
    return { error: `File is too large (max ${MAX_CSV_BYTES / (1024 * 1024)}MB).` };
  }

  const content = await file.text();
  const { results, headerError } = parseChildrenCsv(content);
  if (headerError) return { error: headerError };

  const validRows = results.filter((r) => r.data);
  const rowErrors = results
    .filter((r) => r.errors)
    .map((r) => ({ row: r.row, errors: r.errors! }));

  if (validRows.length > 0) {
    const { error } = await supabase.from('children').insert(
      validRows.map((r) => ({
        tenant_id: context.tenantId,
        first_name: r.data!.firstName,
        last_name: r.data!.lastName || null,
        arabic_first_name: r.data!.arabicFirstName || null,
        arabic_last_name: r.data!.arabicLastName || null,
        pronoun: r.data!.pronoun,
        nationality: r.data!.nationality,
        class_name: r.data!.className || null,
        preferred_language: r.data!.preferredLanguage,
        bilingual_stories: r.data!.bilingualStories,
        avatar_config: DEFAULT_AVATAR_CONFIG,
        created_by: context.userId,
      })),
    );
    if (error) return { error: error.message };
  }

  revalidatePath(`/${locale}/dashboard/children`);
  return { imported: validRows.length, rowErrors: rowErrors.length > 0 ? rowErrors : undefined };
}

export interface RequestConsentResult extends ActionResult {
  consentUrl?: string;
  /** Plaintext 6-digit code, present only for a fresh photo-scoped
   * request — see requestConsentAction's comment above. Staff relay this
   * to the parent themselves (e.g. over WhatsApp, alongside consentUrl). */
  consentCode?: string;
}

export async function requestConsentAction(
  locale: string,
  childId: string,
  includePhotoRequest = false,
  parentPhoneInput = '',
): Promise<RequestConsentResult> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Not signed in.' };

  // childId belonging to context.tenantId is also enforced at the
  // database level now (consent_requests_child_tenant_fkey, migration
  // 0030), which would otherwise surface as a raw foreign-key error —
  // this check exists to give a clear message instead.
  const { data: child } = await supabase
    .from('children')
    .select('id')
    .eq('id', childId)
    .eq('tenant_id', context.tenantId)
    .maybeSingle();
  if (!child) return { error: 'Child not found.' };

  const { data: tenant } = await supabase
    .from('tenants')
    .select('photo_personalization_opt_in')
    .eq('id', context.tenantId)
    .maybeSingle();

  const scope = buildConsentScope({
    requestPhoto: includePhotoRequest,
    tenantOptedIntoPhoto: tenant?.photo_personalization_opt_in ?? false,
    legalReviewCompleted: flags.photoPersonalizationLegalReviewComplete,
  });

  // A photo-scoped request is only answerable after the parent enters a
  // verification code staff relay to them themselves (WhatsApp, alongside
  // the link) -- see migration 0053 and docs/DECISIONS.md "Photo consent:
  // WhatsApp-relayed code replaces SMS OTP". Staff still supply a real
  // parent number up front (kept for display/audit on the consent page),
  // but it no longer triggers an SMS send. Base (non-photo) requests are
  // unaffected: no phone, no code step, same lightweight link-sharing flow
  // as before.
  let parentPhone: string | null = null;
  let consentCode: string | null = null;
  let consentCodeHash: string | null = null;
  if (scope.photo) {
    parentPhone = normalizePhoneNumber(parentPhoneInput);
    if (!parentPhone) {
      return { error: 'A valid parent mobile number is required to request photo consent.' };
    }
    ({ code: consentCode, codeHash: consentCodeHash } = generateConsentCode());
  }

  const { token, tokenHash } = generateConsentToken();
  const { error } = await supabase.from('consent_requests').insert({
    tenant_id: context.tenantId,
    child_id: childId,
    token_hash: tokenHash,
    requested_by: context.userId,
    scope,
    parent_phone: parentPhone,
    consent_code_hash: consentCodeHash,
  });
  if (error) return { error: error.message };

  await supabase.from('children').update({ consent_status: 'pending' }).eq('id', childId);

  // Locale comes from the staff member generating the link, not a
  // separate preference -- whatever language they were using when they
  // clicked "Generate" is the language the parent sees. CONSENT_LINK_BASE_URL
  // is the app's origin only (no /consent suffix baked in); the locale
  // segment is required by next-intl's routing (src/app/[locale]/consent/
  // [token]/page.tsx), and without it the middleware silently falls back
  // to the default locale (English) regardless of what was intended.
  const origin = (process.env.CONSENT_LINK_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  revalidatePath(`/${locale}/dashboard/children/${childId}`);
  // consentCode is returned plaintext exactly once, here -- it's never
  // stored anywhere but consent_code_hash, so this response is the only
  // place staff can see it to relay to the parent.
  return { consentUrl: `${origin}/${locale}/consent/${token}`, consentCode: consentCode ?? undefined };
}

export interface BulkConsentResultRow {
  childId: string;
  childName: string;
  consentUrl?: string;
  error?: string;
}

export interface BulkConsentResult extends ActionResult {
  results?: BulkConsentResultRow[];
}

/**
 * Generates a story-consent link (+ QR, built client-side from the URL) for
 * several children in one pass, instead of opening each child's page
 * individually — see docs/DECISIONS.md "Bulk consent-request generation".
 *
 * Deliberately story-only, never photo: a photo-scoped request needs a real
 * parent phone number per child for the OTP step (migration 0036), and
 * there is no safe way to collect 30 distinct numbers in one bulk action.
 * Nothing here skips or pre-answers any parent's decision — it only saves
 * staff the repetitive navigation of generating the same kind of link
 * child by child; each parent still has to grant it themselves.
 */
export async function requestConsentBulkAction(locale: string, childIds: string[]): Promise<BulkConsentResult> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Not signed in.' };

  const uniqueIds = Array.from(new Set(childIds));
  if (uniqueIds.length === 0) return { error: 'No children selected.' };
  if (uniqueIds.length > MAX_CSV_IMPORT_ROWS) {
    return { error: `You can generate links for at most ${MAX_CSV_IMPORT_ROWS} children at once.` };
  }

  const { data: children } = await supabase
    .from('children')
    .select('id, first_name')
    .eq('tenant_id', context.tenantId)
    .in('id', uniqueIds);
  const childrenById = new Map((children ?? []).map((c) => [c.id as string, c.first_name as string]));

  const origin = (process.env.CONSENT_LINK_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  const results: BulkConsentResultRow[] = [];

  for (const childId of uniqueIds) {
    const childName = childrenById.get(childId);
    if (!childName) {
      results.push({ childId, childName: childId, error: 'Child not found.' });
      continue;
    }

    const { token, tokenHash } = generateConsentToken();
    const { error } = await supabase.from('consent_requests').insert({
      tenant_id: context.tenantId,
      child_id: childId,
      token_hash: tokenHash,
      requested_by: context.userId,
      scope: { story: true, photo: false },
    });
    if (error) {
      results.push({ childId, childName, error: error.message });
      continue;
    }

    await supabase.from('children').update({ consent_status: 'pending' }).eq('id', childId);
    results.push({ childId, childName, consentUrl: `${origin}/${locale}/consent/${token}` });
  }

  revalidatePath(`/${locale}/dashboard/children`);
  return { results };
}

export async function withdrawConsentAction(locale: string, childId: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('withdraw_consent', { target_child_id: childId });
  if (error) return { error: error.message };

  // Withdrawal removes any generated story assets for this child, AND any
  // uploaded reference photo (photo consent is part of what was just
  // withdrawn) — needs the service-role client because it deletes
  // Storage objects, which RLS alone cannot cascade (see
  // src/lib/domain/deletion.ts).
  const context = await getCurrentTenantContext(supabase);
  if (context) {
    const serviceClient = createSupabaseServiceRoleClient();
    await deleteStoryAssetsForChild(serviceClient, context.tenantId, childId);
    await deleteChildPhoto(serviceClient, context.tenantId, childId);
  }

  revalidatePath(`/${locale}/dashboard/children/${childId}`);
  return {};
}

export async function deleteChildAction(locale: string, childId: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Not signed in.' };
  if (context.role !== 'nursery_owner' && context.role !== 'nursery_admin') {
    return { error: 'Only an owner or admin can delete a child.' };
  }

  const serviceClient = createSupabaseServiceRoleClient();
  try {
    await deleteChildCascade(serviceClient, context.tenantId, childId);
  } catch (error) {
    return { error: (error as Error).message };
  }

  revalidatePath(`/${locale}/dashboard/children`);
  return {};
}

const MAX_PHOTO_BYTES = 8 * 1024 * 1024; // 8MB

/**
 * Uploads a reference photo for photo-based story personalisation.
 * Refuses unless ALL FIVE conditions from the product brief hold:
 * feature flag on, legal-review flag on, tenant opted in, a consent
 * request for this child is granted, and that consent's scope actually
 * covers photo use. See docs/DECISIONS.md "Photo personalisation wiring".
 */
export async function uploadChildPhotoAction(locale: string, formData: FormData): Promise<ActionResult> {
  if (!flags.photoPersonalization) {
    return { error: 'Photo personalisation is not enabled on this deployment.' };
  }
  if (!flags.photoPersonalizationLegalReviewComplete) {
    return { error: 'Photo personalisation cannot be used until legal review is complete.' };
  }

  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Not signed in.' };

  const childId = String(formData.get('childId') ?? '');
  const file = formData.get('photo');
  if (!childId || !(file instanceof File)) return { error: 'Choose a photo file first.' };
  if (file.size > MAX_PHOTO_BYTES) {
    return {
      error: 'That photo is too large (max 8MB). Try a smaller image, or export/compress it first.',
    };
  }

  // file.type is just whatever the client claimed in the multipart
  // request — trivially spoofable, and previously the only check here.
  // Sniff the real magic bytes instead, so both the allow-list check and
  // the contentType actually written to Storage reflect what the file
  // really is, not what it claims to be.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffedType = sniffImageMimeType(bytes);
  if (!sniffedType) {
    return {
      error: "That file isn't a JPEG, PNG, or WEBP image — most phone photos and screenshots already use one of these formats, so try a different file.",
    };
  }

  // childId is raw form input — verify it's actually this tenant's own
  // child before doing anything else with it. Without this, a tenant
  // member could submit another tenant's child id and, if that child
  // happened to already have photo consent granted, borrow it to skip
  // this tenant's own consent gate entirely (migration 0032 closes the
  // same hole at the database level too, in has_granted_photo_consent
  // itself; this is the friendlier, earlier error).
  const { data: child } = await supabase
    .from('children')
    .select('id')
    .eq('id', childId)
    .eq('tenant_id', context.tenantId)
    .maybeSingle();
  if (!child) return { error: 'Child not found.' };

  const { data: hasConsent, error: consentError } = await supabase.rpc('has_granted_photo_consent', {
    target_child_id: childId,
  });
  if (consentError) {
    console.error('uploadChildPhotoAction: has_granted_photo_consent failed', consentError);
    return { error: "Couldn't check photo consent for this child — try again in a moment." };
  }

  if (context.tenantType === 'family') {
    // A family tenant has no separate parent to ask — the account owner
    // IS the child's parent/guardian — so there's no per-tenant opt-in
    // toggle and no multi-party request/wait/respond flow to go through.
    // Instead, the single required checkbox on the upload form itself
    // (see PhotoUpload.tsx requireFamilyConsentCheckbox) grants a
    // consent_requests row atomically with this same upload, the first
    // time only. See docs/DECISIONS.md "Family photo consent: a single
    // checkbox at upload time".
    if (!hasConsent) {
      if (formData.get('familyPhotoConsent') !== 'on') {
        return { error: 'Check the consent box above, then try uploading again.' };
      }
      const { tokenHash } = generateConsentToken();
      const { error: grantError } = await supabase.from('consent_requests').insert({
        tenant_id: context.tenantId,
        child_id: childId,
        token_hash: tokenHash,
        scope: { story: true, photo: true },
        status: 'granted',
        requested_by: context.userId,
        responded_at: new Date().toISOString(),
      });
      if (grantError) {
        console.error('uploadChildPhotoAction: consent_requests insert failed', grantError);
        return { error: "Couldn't save your consent — try again in a moment." };
      }
    }
  } else {
    const { data: tenant } = await supabase
      .from('tenants')
      .select('photo_personalization_opt_in')
      .eq('id', context.tenantId)
      .maybeSingle();
    if (!tenant?.photo_personalization_opt_in) {
      return {
        error: 'This organisation has not turned on photo personalisation yet — ask the owner to enable it in Settings.',
      };
    }
    if (!hasConsent) {
      return {
        error: "This child's parent hasn't granted photo consent yet — request it from this child's page first.",
      };
    }
  }

  const extension = sniffedType === 'image/png' ? 'png' : sniffedType === 'image/webp' ? 'webp' : 'jpg';
  const assetPath = `${context.tenantId}/children/${childId}/photo.${extension}`;

  const serviceClient = createSupabaseServiceRoleClient();
  const { error: uploadError } = await serviceClient.storage
    .from(STORY_ASSETS_BUCKET)
    .upload(assetPath, bytes, { contentType: sniffedType, upsert: true });
  if (uploadError) {
    console.error('uploadChildPhotoAction: storage upload failed', uploadError);
    return { error: "Couldn't upload that photo — try again in a moment." };
  }

  const { error: updateError } = await supabase
    .from('children')
    .update({ photo_asset_path: assetPath })
    .eq('id', childId);
  if (updateError) {
    console.error('uploadChildPhotoAction: children update failed', updateError);
    return { error: "The photo uploaded, but saving it to this child's profile failed — try again." };
  }

  await serviceClient.from('audit_logs').insert({
    tenant_id: context.tenantId,
    actor_user_id: context.userId,
    action: 'child_photo_uploaded',
    target_type: 'child',
    target_id: childId,
    metadata: {},
  });

  revalidatePath(`/${locale}/dashboard/children/${childId}`);
  return {};
}

export async function removeChildPhotoAction(locale: string, childId: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const context = await getCurrentTenantContext(supabase);
  if (!context) return { error: 'Not signed in.' };

  const serviceClient = createSupabaseServiceRoleClient();
  await deleteChildPhoto(serviceClient, context.tenantId, childId);

  revalidatePath(`/${locale}/dashboard/children/${childId}`);
  return {};
}
