/**
 * Client-only. Downscales and re-encodes an image to JPEG so it comfortably
 * fits under Next.js's default 1MB Server Action body limit (see
 * docs/DECISIONS.md "Compress reference photos client-side before upload")
 * -- a full-resolution phone photo is routinely 3-8MB and was getting
 * rejected with a 413 before even reaching our own validation.
 */

const MAX_DIMENSION = 1600;
const TARGET_BYTES = 900 * 1024;
const MIN_QUALITY = 0.5;
const QUALITY_STEP = 0.1;

export class ImageCompressionError extends Error {}

export async function compressImageFile(file: File): Promise<File> {
  // Already small enough (most desktop screenshots, pre-compressed
  // photos) -- skip re-encoding entirely rather than lose quality for
  // nothing.
  if (file.size <= TARGET_BYTES) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageCompressionError("Couldn't read that image file.");
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageCompressionError("Couldn't process that image in this browser.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  let quality = 0.85;
  let blob: Blob | null = null;
  while (quality >= MIN_QUALITY) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= TARGET_BYTES) break;
    quality -= QUALITY_STEP;
  }

  if (!blob) throw new ImageCompressionError("Couldn't compress that image.");
  if (blob.size > TARGET_BYTES) {
    throw new ImageCompressionError('That photo is too large even after compression. Try a different one.');
  }

  return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
}
