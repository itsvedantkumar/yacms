import sharp from 'sharp';
import { ValidationError } from './errors';
import { PHOTO_SIDE } from './photo-limits';

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

/** What a file is by its first bytes, whatever it calls itself. Nothing else is opened. */
export function sniffPhoto(bytes: Uint8Array): 'jpeg' | 'png' | 'webp' | null {
  const has = (signature: number[], at = 0) =>
    signature.every((byte, i) => bytes[at + i] === byte);
  if (has(JPEG)) return 'jpeg';
  if (has(PNG)) return 'png';
  if (has(RIFF) && has(WEBP, 8)) return 'webp';
  return null;
}

export type SmallPhoto = { content: Buffer; width: number; height: number };

/** The photo upright, as WebP of at most `PHOTO_SIDE`, without its hidden data. */
export async function shrinkPhoto(bytes: Buffer): Promise<SmallPhoto> {
  try {
    const { data, info } = await sharp(bytes, {
      limitInputPixels: 50_000_000,
      autoOrient: true,
    })
      .resize({
        ...{ width: PHOTO_SIDE, height: PHOTO_SIDE },
        ...{ fit: 'inside', withoutEnlargement: true },
      })
      .webp({ quality: 72 })
      // The next photo waits for this one.
      .timeout({ seconds: 20 })
      .toBuffer({ resolveWithObject: true });
    return { content: data, width: info.width, height: info.height };
  } catch {
    throw new ValidationError('The app cannot read this photo. Send it again as a JPEG.');
  }
}
