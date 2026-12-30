import { ValidationError } from '@/domain/errors';
import { PAGE_BYTES, PHOTO_SIDE } from '@/domain/photo-limits';

/** One page of a prescription: what is sent, and the same file as an address to show it. */
export type PhotoPage = { file: File; url: string; width: number; height: number };

const MAX_FILE_BYTES = 50_000_000;
export const NOT_A_PHOTO = 'This file cannot be opened as a photo. Choose a JPEG or PNG.';

/** A photo of any usual size, upright and small enough to send. */
export async function toPage(file: File): Promise<PhotoPage> {
  if (file.size > MAX_FILE_BYTES) {
    throw new ValidationError('This file is too large. Choose a photo of at most 50 MB.');
  }
  // Turns a photo taken sideways upright by itself.
  const photo = await createImageBitmap(file).catch(() => {
    throw new ValidationError(NOT_A_PHOTO);
  });
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, PHOTO_SIDE / Math.max(photo.width, photo.height));
  const width = Math.max(1, Math.round(photo.width * scale));
  const height = Math.max(1, Math.round(photo.height * scale));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  // A JPEG has no transparency: what is see-through would become black.
  context.fillStyle = 'white';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(photo, 0, 0, width, height);
  photo.close();

  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    if (blob && blob.size <= PAGE_BYTES) {
      const page = new File([blob], 'page.jpg', { type: blob.type });
      return { file: page, url: await dataUrl(page), width, height };
    }
  }
  throw new ValidationError(NOT_A_PHOTO);
}

/**
 * The security policy of the pages allows no `blob:` address. Without
 * `Promise.withResolvers`, which phones from before 2024 do not know.
 */
function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new ValidationError(NOT_A_PHOTO));
    reader.readAsDataURL(file);
  });
}
