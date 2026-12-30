/*
 * What the browser has to know too. `services/photos.ts` cannot be loaded there.
 */

/** The longest side of a kept photo, in pixels. */
export const PHOTO_SIDE = 1800;
export const PHOTOS_PER_PRESCRIPTION = 4;
/** One page as the patient's page sends it. All of them go in one request (next.config.ts). */
export const PAGE_BYTES = 1_000_000;
