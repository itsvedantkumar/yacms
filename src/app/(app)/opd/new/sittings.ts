import type { BookableDoctor, OpenSitting, Visit } from '@/services/appointments';

export type DoctorSittings = Pick<BookableDoctor, 'name' | 'sittings'>;

/** The doctor to start with, when only one can be booked on this day. */
export function onlyDoctorOn(
  doctors: BookableDoctor[],
  date: string
): BookableDoctor | undefined {
  const free = doctors.filter(({ sittings }) =>
    sittings.some((sitting) => sitting.date === date && !sitting.closed)
  );
  return free.length === 1 ? free[0] : undefined;
}

/** The chosen sitting while it is open; without a choice the next one that is. */
export function defaultSitting(
  { sittings }: DoctorSittings,
  date: string,
  choice: number | null
): OpenSitting | undefined {
  const open = sittings.filter((sitting) => sitting.date === date && !sitting.closed);
  if (choice !== null) return open.find(({ id }) => id === choice);
  return open.find((sitting) => !sitting.isOver) ?? open.at(-1);
}

/** The first free sitting after this one, or else the first free one at all. */
export function nextOpenSitting(
  { sittings }: DoctorSittings,
  { date, startTime }: Pick<Visit, 'date' | 'startTime'>
): OpenSitting | undefined {
  const open = sittings.filter((sitting) => !sitting.closed && !sitting.isOver);
  const isLater = (sitting: OpenSitting) =>
    `${sitting.date} ${sitting.startTime}` > `${date} ${startTime}`;
  return open.find(isLater) ?? open[0];
}
