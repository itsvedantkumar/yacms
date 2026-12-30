import { BarChart } from '@/components/bar-chart';
import { LinkButton } from '@/components/button';
import { BILL_TYPE_LABELS, formatDay, MODE_LABELS } from '@/components/format';
import { Icon } from '@/components/icon';
import { Meter } from '@/components/meter';
import { Panel } from '@/components/panel';
import { Split } from '@/components/split';
import { StatCards } from '@/components/stat';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { listOpd } from '@/services/appointments';
import type { BillType } from '@/services/bills/insert';
import { listDoctors } from '@/services/doctors';
import {
  admittedNow,
  collectedByType,
  collectedToday,
  collectionByDay,
} from '@/services/home-numbers';
import { dues } from '@/services/patient-history';
import { listSummaryWork } from '@/services/summaries';
import { admittedRow } from './doctor-home';
import {
  admittedCard,
  DoctorsToday,
  feesCard,
  type Home,
  HomePage,
  PendingPayments,
  SHORT,
  ShortList,
  visitsOf,
} from './home-parts';

export const OwnerHome: Home = async ({ db, actor }) => {
  const [collected, days, departments, oldest, doctors, admitted, { toSign }] =
    await Promise.all([
      collectedToday(db, actor),
      collectionByDay(db, actor, 14),
      collectedByType(db, actor),
      dues(db, actor, { before: istDate(), limit: SHORT }),
      listOpd(db, actor, { date: istDate() }),
      admittedNow(db, actor),
      // Nothing for an owner who is not one of the doctors.
      listSummaryWork(db, actor),
    ]);
  const isNew = doctors.length === 0 && (await listDoctors(db, actor)).length === 0;
  const visits = visitsOf(doctors);
  return (
    <HomePage
      actor={actor}
      line="Here is the clinic so far today."
      actions={<LinkButton href="/reports/day-end">Day end report</LinkButton>}
    >
      <StatCards
        label="Today"
        stats={[
          {
            href: '/reports/day-end',
            icon: 'money',
            look: 'filled',
            value: formatINR(collected.reduce((sum, { paise }) => sum + paise, 0)),
            label: 'Collected today',
            note: collected
              // A line never ends between a mode and its amount.
              .map(({ mode, paise }) => `${MODE_LABELS[mode]}\u00a0${formatINR(paise)}`)
              .join(', '),
          },
          feesCard(visits, '/opd'),
          { href: '/opd', icon: 'opd', value: visits.booked, label: 'OPD visits today' },
          admittedCard(admitted),
        ]}
      />
      <Split
        mode="aside"
        pane={
          <>
            <PendingPayments bills={oldest} />
            <DoctorsToday doctors={doctors} />
          </>
        }
      >
        {isNew && <GettingStarted />}
        {toSign.length > 0 && (
          <ShortList title="Summaries to sign" rows={toSign.map(admittedRow)} />
        )}
        <Collection days={days} />
        <Departments departments={departments} />
      </Split>
    </HomePage>
  );
};

/** Until there is a doctor nobody can book a visit. */
function GettingStarted() {
  const steps = [
    { href: '/settings/doctors', name: 'Doctors', below: 'Their fees and sittings' },
    { href: '/settings/services', name: 'Price lists', below: 'OPD, IPD and lab' },
    { href: '/settings/staff', name: 'Staff', below: 'A login for each person' },
    { href: '/settings/clinic', name: 'Clinic details', below: 'As printed on bills' },
  ];
  return (
    <ShortList
      title="Getting started"
      rows={steps.map((step) => ({
        ...step,
        key: step.href,
        end: (
          <span className="inline-block align-middle text-quiet">
            <Icon name="chevron" />
          </span>
        ),
      }))}
    />
  );
}

function Collection({ days }: { days: { date: string; paise: number }[] }) {
  return (
    <Panel title="Money collected" note="Last 14 days">
      {days.every(({ paise }) => paise === 0) ? (
        <p className="text-quiet">No payments in these days.</p>
      ) : (
        <BarChart
          caption="Collection in rupees, last 14 days"
          axisLabel={shortRupees}
          bars={days.map(({ date, paise }, i) => {
            const isToday = i === days.length - 1;
            return {
              label: isToday ? 'Today' : String(Number(date.slice(8))),
              value: paise,
              name: `${isToday ? 'Today, ' : ''}${formatDay(date)}: ${formatINR(paise)}`,
              href: `/reports/day-end?date=${date}`,
            };
          })}
        />
      )}
    </Panel>
  );
}

const oneDecimal = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

/** `₹850`, `₹25k` or, from a lakh on, `₹1.3L`. */
function shortRupees(paise: number): string {
  const rupees = Math.round(paise / 100);
  if (rupees >= 100_000) return `₹${oneDecimal.format(rupees / 100_000)}L`;
  if (rupees >= 1000) return `₹${oneDecimal.format(rupees / 1000)}k`;
  return `₹${rupees}`;
}

/** How the money of today is shared out. A department that gave back more has no bar. */
function Departments({
  departments,
}: {
  departments: { type: BillType; paise: number }[];
}) {
  const taken = departments.reduce((sum, { paise }) => sum + Math.max(0, paise), 0);
  const sorted = departments.toSorted((a, b) => b.paise - a.paise);
  return (
    <Panel title="Where today’s money came from">
      {departments.every(({ paise }) => paise === 0) ? (
        <p className="text-quiet">No payments today yet.</p>
      ) : (
        <ul className="grid gap-4">
          {sorted.map(({ type, paise }) => (
            <li key={type} className="grid gap-2">
              <p className="flex justify-between gap-4">
                {BILL_TYPE_LABELS[type]}
                <span className="font-semibold tabular-nums">{formatINR(paise)}</span>
              </p>
              <Meter part={taken === 0 ? 0 : Math.max(0, paise) / taken} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
