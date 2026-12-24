import type { OpdDoctor } from '@/services/appointments';

/** Places taken in these sittings; a cancelled visit takes none. */
export const countBooked = (sittings: OpdDoctor['sittings']): number =>
  sittings.flatMap(({ visits }) => visits).filter(({ status }) => status === 'booked')
    .length;

/** `1 patient is` or `3 patients are` */
export const patientsAre = (count: number): string =>
  count === 1 ? '1 patient is' : `${count} patients are`;
