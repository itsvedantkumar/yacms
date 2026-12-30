import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Actor } from '@/auth/permissions';
import { Avatar } from '@/components/avatar';
import { linkButtonClass } from '@/components/button';
import { BILL_TYPE_LABELS, formatDay, formatTime } from '@/components/format';
import { Meter } from '@/components/meter';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { StatusBadge } from '@/components/status-badge';
import type { Db } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { OpdDoctor } from '@/services/appointments';
import { collectedToday } from '@/services/home-numbers';
import type { DueRow } from '@/services/patient-history';
import { countWord, greeting, todayLine } from './greeting';
import { countBooked } from './opd/booked';
import { owedForVisit } from './opd/visit-money';

/** The home screen of one role, from its greeting on. */
export type Home = (props: { db: Db; actor: Actor }) => Promise<ReactNode>;

/** The greeting, the day and the buttons of this desk, then its cards. */
export function HomePage({
  actor,
  line,
  actions,
  children,
}: {
  actor: Actor;
  /** After the date: "Four doctors are sitting today." */
  line?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Page
      title={greeting(actor.name)}
      subtitle={[todayLine(), line].filter(Boolean).join(' ')}
      actions={actions}
    >
      {children}
    </Page>
  );
}

type Row = {
  key: number | string;
  /** Left out where there is no screen to open. */
  href?: string;
  name: string;
  /** Whose initials stand before the name. */
  personId?: number;
  /** A quiet line below the name. */
  below?: ReactNode;
  /** At the right end: an amount, a count or a `StatusBadge`. */
  end: ReactNode;
  /** How much of something is taken, from 0 to 1. */
  meter?: number;
};

/** Rows of a list that has a full screen of its own. */
export const SHORT = 5;

/**
 * A card with a few lines, each a link if it has an address. With `seeAll`, the address of
 * the full list, only the first five are shown.
 */
export function ShortList({
  title,
  note,
  rows,
  seeAll,
  empty,
}: {
  title: string;
  /** Quiet words right of the title: what the ends of the lines say. */
  note?: string;
  rows: Row[];
  seeAll?: string;
  empty?: string;
}) {
  return (
    <Panel title={title} note={rows.length > 0 && note}>
      {rows.length === 0 ? (
        <p className="text-quiet">{empty}</p>
      ) : (
        <ul className="-my-2">
          {(seeAll ? rows.slice(0, SHORT) : rows).map((row) => (
            <li
              key={row.key}
              className={`flex items-center gap-3 border-line py-3 not-first:border-t first:pt-1 ${row.href ? 'linked-row' : ''}`}
            >
              {row.personId !== undefined && <Avatar id={row.personId} name={row.name} />}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium wrap-anywhere">
                      {row.href ? (
                        <Link href={row.href} className="row-link hover:text-accent-dark">
                          {row.name}
                        </Link>
                      ) : (
                        row.name
                      )}
                    </p>
                    {row.below && (
                      <div className="text-small text-quiet tabular-nums">
                        {row.below}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right whitespace-nowrap tabular-nums">
                    {row.end}
                  </div>
                </div>
                {row.meter !== undefined && (
                  <div className="mt-2">
                    <Meter part={row.meter} />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {seeAll && rows.length > 0 && (
        <Link href={seeAll} className={`mt-1 -mb-3 ${linkButtonClass}`}>
          See all<span className="sr-only">: {title}</span>
        </Link>
      )}
    </Panel>
  );
}

const quiet = (text: string) => <span className="text-small text-quiet">{text}</span>;
const placesOf = ({ sittings }: OpdDoctor) =>
  sittings.reduce((sum, { maxPatients }) => sum + maxPatients, 0);

/** Who sits today and when, and how many places of all sittings are taken. */
export function DoctorsToday({ doctors }: { doctors: OpdDoctor[] }) {
  return (
    <ShortList
      title="Doctors today"
      note="Tokens given"
      empty="No doctor sits today."
      rows={doctors.map((doctor) => {
        const booked = countBooked(doctor.sittings);
        const places = placesOf(doctor);
        return {
          key: doctor.id,
          personId: doctor.id,
          href: `/opd?doctor=${doctor.id}`,
          name: doctor.name,
          below: (
            <>
              {doctor.speciality}
              {doctor.sittings.map(({ id, startTime, endTime }) => (
                <span key={id}>
                  ,{' '}
                  <span className="inline-block">
                    {formatTime(startTime)} to {formatTime(endTime)}
                  </span>
                </span>
              ))}
            </>
          ),
          end: doctor.isAway ? (
            <StatusBadge tone="warn">Away</StatusBadge>
          ) : booked >= places ? (
            <StatusBadge tone="warn">Full</StatusBadge>
          ) : (
            quiet(`${booked} of ${places}`)
          ),
          meter: doctor.isAway || places === 0 ? undefined : booked / places,
        };
      })}
    />
  );
}

/** Bills of earlier days with money still to come, the oldest first. */
export function PendingPayments({ bills }: { bills: DueRow[] }) {
  return (
    <ShortList
      title="Pending payments"
      note="From earlier days"
      seeAll="/dues"
      empty="No bill is waiting for money."
      rows={bills.map((bill) => ({
        key: bill.id,
        personId: bill.patientId,
        href: `/patients/${bill.patientId}`,
        name: bill.patientName,
        below: `${BILL_TYPE_LABELS[bill.type]} bill, ${formatDay(istDate(bill.createdAt))}`,
        end: <StatusBadge tone="warn">{formatINR(bill.balancePaise)}</StatusBadge>,
      }))}
    />
  );
}

/**
 * The visits of today and their money. A doctor who is away sees nobody: those visits are
 * to be moved, and neither they nor the places are counted.
 */
export function visitsOf(doctors: OpdDoctor[]) {
  const sitting = doctors.filter(({ isAway }) => !isAway);
  const visits = sitting
    .flatMap(({ sittings }) => sittings.flatMap((one) => one.visits))
    .filter(({ status }) => status === 'booked');
  const owing = visits.filter((visit) => owedForVisit(visit) > 0);
  return {
    sitting: sitting.length,
    booked: visits.length,
    places: sitting.reduce((sum, doctor) => sum + placesOf(doctor), 0),
    owedPaise: owing.reduce((sum, visit) => sum + owedForVisit(visit), 0),
    owedBy: new Set(owing.map(({ patient }) => patient.id)).size,
  };
}

/** The card "Fees not collected". */
export function feesCard(
  { owedPaise, owedBy }: ReturnType<typeof visitsOf>,
  href: string
) {
  return {
    href,
    label: 'Fees not collected',
    icon: 'dues',
    look: 'waiting',
    value: formatINR(owedPaise),
    note:
      owedBy === 0
        ? 'No fee is waiting'
        : `From ${owedBy === 1 ? 'one patient' : `${owedBy} patients`}`,
  } as const;
}

/** The card "Admitted now". */
export function admittedCard({ now, today }: { now: number; today: number }) {
  return {
    href: '/ipd',
    label: 'Admitted now',
    icon: 'ipd',
    value: now,
    note: today === 0 ? 'Nobody came in today' : `${countWord(today)} came in today`,
  } as const;
}

/** The card with the money this person took today, in cash and otherwise. */
export async function ownCollection({ db, actor }: { db: Db; actor: Actor }) {
  const collected = await collectedToday(db, actor);
  const total = collected.reduce((sum, { paise }) => sum + paise, 0);
  const cash = collected.find(({ mode }) => mode === 'cash')?.paise ?? 0;
  return {
    href: '/reports/day-end',
    label: 'You collected today',
    icon: 'money',
    value: formatINR(total),
    note:
      collected.length === 0
        ? 'Nothing yet'
        : `${formatINR(cash)} in cash, ${formatINR(total - cash)} other`,
  } as const;
}
