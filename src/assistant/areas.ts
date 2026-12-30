import { type Actor, can, type Permission } from '@/auth/permissions';

export const LINK_AREAS = [
  'stock',
  'doctors',
  'prices',
  'patients',
  'prescriptions',
] as const;
export type LinkArea = (typeof LINK_AREAS)[number];

export const AREA_WORDS: Record<LinkArea, string> = {
  stock: 'medicines and stock',
  doctors: 'doctors and their timings',
  prices: 'price lists',
  patients: 'new patients',
  prescriptions: 'prescription photos',
};

/** A new patient is first compared with those already registered, hence `patient.read`. */
const NEEDED: Record<LinkArea, readonly Permission[]> = {
  stock: ['stock.manage'],
  doctors: ['settings.manage'],
  prices: ['settings.manage'],
  patients: ['patient.create', 'patient.read'],
  prescriptions: ['patient.read'],
};

/** What an assistant link of this person may add to. */
export function linkAreas(actor: Actor): LinkArea[] {
  return LINK_AREAS.filter((area) =>
    NEEDED[area].every((permission) => can(actor, permission))
  );
}
