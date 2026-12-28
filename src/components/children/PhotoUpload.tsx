'use client';

import { useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { useTranslations } from 'next-intl';
import { removeChildPhotoAction, uploadChildPhotoAction } from '@/lib/actions/children';
import type { ActionResult } from '@/lib/actions/auth';
import { useSafeFormReducer } from '@/lib/actions/use-safe-form-reducer';
import { Button } from '@/components/ui/Button';
import { SubmitButton } from '@/components/ui/SubmitButton';
import { compressImageFile, ImageCompressionError } from './image-compression';

export function PhotoUpload({
  locale,
  childId,
  hasPhoto,
  photoUrl,
  requireFamilyConsentCheckbox = false,
}: {
  locale: string;
  childId: string;
  hasPhoto: boolean;
  photoUrl: string | null;
  /** Family tenants have no separate multi-party consent flow to wait on
   * (the account owner IS the child's parent/guardian) — see
   * docs/DECISIONS.md "Family photo consent: a single checkbox at upload
   * time". When true, shows one required checkbox right above the file
   * input so granting consent and uploading happen in a single action,
   * instead of the nursery flow's separate request/wait/respond steps. */
  requireFamilyConsentCheckbox?: boolean;
}) {
  const t = useTranslations('children.photoUpload');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadState, uploadFormAction] = useFormState<ActionResult, FormData>(
    useSafeFormReducer(async (_prev, formData) => uploadChildPhotoAction(locale, formData)),
    {},
  );
  const [isRemoving, setIsRemoving] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressionError, setCompressionError] = useState<string | null>(null);

  async function handleRemove() {
    setIsRemoving(true);
    await removeChildPhotoAction(locale, childId);
    setIsRemoving(false);
  }

  // A full-resolution phone photo (3-8MB) was hitting Next's 1MB Server
  // Action body limit before it ever reached our own 8MB/format checks
  // in uploadChildPhotoAction -- see docs/DECISIONS.md "Compress
  // reference photos client-side before upload". Replace the file
  // input's own selection with the compressed version via DataTransfer
  // so the rest of the form (useFormState, SubmitButton's pending state)
  // stays untouched -- it just submits whatever the input now holds.
  async function handleFileChange() {
    const input = fileInputRef.current;
    const file = input?.files?.[0];
    if (!input || !file) return;

    setCompressionError(null);
    setIsCompressing(true);
    try {
      const compressed = await compressImageFile(file);
      if (compressed !== file) {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(compressed);
        input.files = dataTransfer.files;
      }
    } catch (error) {
      input.value = '';
      setCompressionError(
        error instanceof ImageCompressionError ? error.message : "Couldn't process that photo — try a different one.",
      );
    } finally {
      setIsCompressing(false);
    }
  }

  if (hasPhoto) {
    return (
      <div className="flex items-center gap-4">
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt={t('referencePhotoAlt')} className="h-20 w-20 rounded-xl2 object-cover" />
        )}
        <Button variant="danger" size="sm" onClick={handleRemove} isLoading={isRemoving}>
          {t('removePhoto')}
        </Button>
      </div>
    );
  }

  return (
    <form action={uploadFormAction} className="flex flex-col gap-3">
      <input type="hidden" name="childId" value={childId} />
      {requireFamilyConsentCheckbox && (
        <label className="flex items-start gap-2 text-sm text-ink-600">
          <input
            type="checkbox"
            name="familyPhotoConsent"
            required
            className="focus-ring mt-0.5 h-4 w-4 rounded border-[rgb(var(--color-border))]"
          />
          <span>{t('familyConsentText')}</span>
        </label>
      )}
      <p className="text-xs text-ink-500">{t('compositionHint')}</p>
      <input
        ref={fileInputRef}
        type="file"
        name="photo"
        accept="image/jpeg,image/png,image/webp"
        required
        onChange={handleFileChange}
        className="focus-ring rounded-lg border border-[rgb(var(--color-border))] p-2 text-sm"
      />
      {isCompressing && <p className="text-xs text-ink-500">{t('compressing')}</p>}
      {compressionError && <p className="text-sm text-coral-600">{compressionError}</p>}
      {uploadState?.error && <p className="text-sm text-coral-600">{uploadState.error}</p>}
      <SubmitButton size="sm" className="self-start" disabled={isCompressing}>
        {t('uploadPhoto')}
      </SubmitButton>
    </form>
  );
}
