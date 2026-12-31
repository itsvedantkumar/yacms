import { type Actor, can, type Permission } from '@/auth/permissions';
import { requestRepo } from '@/domain/request-repo';

/** What every link may add to. */
export const LINK_AREAS = [
  'stock',
  'doctors',
  'prices',
  'patients',
  'prescriptions',
] as const;
/** What a link has on top once the owner lets it answer questions and change visits. */
export const MORE_AREAS = [
  'day',
  'visits',
  'days_off',
  'patient_details',
  'find_patients',
  'dues',
  'stock_counts',
  'requests',
] as const;
export type LinkArea = (typeof LINK_AREAS)[number] | (typeof MORE_AREAS)[number];

export const AREA_WORDS: Record<LinkArea, string> = {
  stock: 'medicines and stock',
  doctors: 'doctors and their timings',
  prices: 'price lists',
  patients: 'new patients',
  prescriptions: 'prescription photos',
  day: "the day's numbers",
  visits: 'visits',
  days_off: "doctors' days off",
  patient_details: 'corrections of patient details',
  find_patients: 'finding patients',
  dues: 'pending payments',
  stock_counts: 'what is in stock',
  requests: 'requests for the app',
};

/** A new patient is first compared with those already registered, hence `patient.read`. */
const NEEDED: Record<LinkArea, readonly Permission[]> = {
  stock: ['stock.manage'],
  doctors: ['settings.manage'],
  prices: ['settings.manage'],
  patients: ['patient.create', 'patient.read'],
  prescriptions: ['patient.read'],
  day: ['report.own'],
  visits: ['appointment.manage', 'patient.read'],
  days_off: ['leave.manage'],
  patient_details: ['patient.update', 'patient.read'],
  find_patients: ['patient.read'],
  dues: ['dues.read'],
  stock_counts: ['stock.manage'],
  requests: [],
};

const isAllowed = (actor: Actor, area: LinkArea) =>
  NEEDED[area].every((permission) => can(actor, permission));

/** What an assistant link of this person may add to. */
export function linkAreas(actor: Actor): LinkArea[] {
  return LINK_AREAS.filter((area) => isAllowed(actor, area));
}

/** What the owner can allow it on top. Nothing for someone who cannot have a link. */
export function moreAreas(actor: Actor): LinkArea[] {
  if (linkAreas(actor).length === 0) return [];
  return MORE_AREAS.filter(
    (area) => isAllowed(actor, area) && (area !== 'requests' || requestRepo() !== null)
  );
}
