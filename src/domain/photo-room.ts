const DEFAULT_MB = 400;

/** What all photos together may take, from `PHOTO_STORAGE_MB`: 0 keeps none. */
export function photoRoomBytes(): number {
  const typed = process.env.PHOTO_STORAGE_MB?.trim() ?? '';
  return (/^\d+$/.test(typed) ? Number(typed) : DEFAULT_MB) * 1_000_000;
}
