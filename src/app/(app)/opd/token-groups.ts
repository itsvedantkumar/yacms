import { formatTime } from '@/components/format';
import type { OpdDoctor, Visit } from '@/services/appointments';

/** The visits of one sitting: tokens start at 1 in each. */
export type TokenGroup = {
  /** The sitting. */
  key: number;
  doctorId: number;
  /** The doctor, and the hours where the same doctor sits twice. */
  title: string;
  isAway: boolean;
  visits: Visit[];
};

export function tokenGroups(doctors: OpdDoctor[]): TokenGroup[] {
  return doctors.flatMap(({ id, name, isAway, sittings }) =>
    sittings.map((sitting) => {
      const hours = `${formatTime(sitting.startTime)} to ${formatTime(sitting.endTime)}`;
      return {
        key: sitting.id,
        doctorId: id,
        title: sittings.length > 1 ? `${name}, ${hours}` : name,
        isAway,
        visits: sitting.visits,
      };
    })
  );
}
