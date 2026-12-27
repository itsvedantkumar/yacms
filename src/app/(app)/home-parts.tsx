import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Actor } from '@/auth/permissions';
import { linkClass } from '@/components/button';
import { StatusBadge } from '@/components/status-badge';
import type { Db } from '@/db/client';
import { formatINR } from '@/domain/money';
import type { OpdDoctor } from '@/services/appointments';
import { collectedToday } from '@/services/home-numbers';
import { countBooked } from './opd/booked';

/** What stands below the title for one role: the numbers of the day, then the lists. */
export type Home = (props: { db: Db; actor: Actor }) => Promise<ReactNode>;

type Row = {
  key: number | string;
  /** Left out where there is no screen to open. */
  href?: string;
  name: string;
  /** One or two words beside the name. */
  about?: string;
  /** What may be longer, on a line below the name. */
  below?: ReactNode;
  /** At the right end: an amount, a count or a `StatusBadge`. */
  end: ReactNode;
};

/** Rows of a list that has a full screen of its own. */
export const SHORT = 5;

/**
 * A few lines, each a link if it has an address, that fill the column they are in. With
 * `seeAll`, the address of the full list, only the first five are shown.
 */
export function ShortList({
  title,
  rows,
  seeAll,
  empty,
}: {
  title: string;
  rows: Row[];
  seeAll?: string;
  empty?: string;
}) {
  return (
    <section className="min-w-0">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2>{title}</h2>
        {seeAll && rows.length > 0 && (
          <Link href={seeAll} className={linkClass}>
            See all<span className="sr-only">: {title}</span>
          </Link>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-quiet">{empty}</p>
      ) : (
        <div className="-mx-gutter overflow-x-auto">
          <table className="w-full border-collapse">
            <caption className="sr-only">{title}</caption>
            <tbody>
              {(seeAll ? rows.slice(0, SHORT) : rows).map((row) => (
                <tr
                  key={row.key}
                  className={`border-b border-line ${row.href ? 'linked-row hover:bg-line-soft' : ''}`}
                >
                  <th
                    scope="row"
                    className="h-row py-2 pl-gutter text-left wrap-anywhere"
                  >
                    {row.href ? (
                      <Link href={row.href} className="row-link font-semibold">
                        {row.name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{row.name}</span>
                    )}
                    {row.below && (
                      <div className="text-small font-normal text-quiet">{row.below}</div>
                    )}
                  </th>
                  {row.about && <td className="py-2 pl-4 text-quiet">{row.about}</td>}
                  <td className="py-2 pr-gutter pl-4 text-right font-medium whitespace-nowrap tabular-nums">
                    {row.end}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Who sits today, and how many places of all sittings are taken. */
export function DoctorsToday({ doctors }: { doctors: OpdDoctor[] }) {
  return (
    <ShortList
      title="Doctors today"
      empty="No doctor sits today."
      rows={doctors.map((doctor) => ({
        key: doctor.id,
        href: `/opd?doctor=${doctor.id}`,
        name: doctor.name,
        about: doctor.speciality,
        end: <Places doctor={doctor} />,
      }))}
    />
  );
}

function Places({ doctor }: { doctor: OpdDoctor }) {
  if (doctor.isAway) return <StatusBadge tone="warn">Away</StatusBadge>;
  const booked = countBooked(doctor.sittings);
  const limit = doctor.sittings.reduce((sum, { maxPatients }) => sum + maxPatients, 0);
  if (booked >= limit) return <StatusBadge tone="warn">Full</StatusBadge>;
  return `${booked} of ${limit}`;
}

/** The number of booked visits, and those of them whose fee is still to be collected. */
export function visitsOf(doctors: OpdDoctor[]) {
  const sittings = doctors.flatMap((doctor) => doctor.sittings);
  const unpaid = sittings
    .flatMap(({ visits }) => visits)
    .filter(
      ({ status, bill, feePaise }) => status === 'booked' && bill === null && feePaise > 0
    );
  return { booked: countBooked(sittings), unpaid };
}

export async function ownCollection({ db, actor }: { db: Db; actor: Actor }) {
  const collected = await collectedToday(db, actor);
  return {
    href: '/reports/day-end',
    label: 'You collected today',
    value: formatINR(collected.reduce((sum, { paise }) => sum + paise, 0)),
  };
}
