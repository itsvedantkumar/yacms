import { BarChart } from '@/components/bar-chart';
import { BILL_TYPE_LABELS, MODE_LABELS } from '@/components/format';
import { Icon } from '@/components/icon';
import { Split } from '@/components/split';
import { StatStrip } from '@/components/stat';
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
import { dues, duesTotal } from '@/services/patient-history';
import { listSummaryWork } from '@/services/summaries';
import { admittedRow } from './doctor-home';
import { DoctorsToday, type Home, SHORT, ShortList, visitsOf } from './home-parts';

export const OwnerHome: Home = async ({ db, actor }) => {
  const [collected, days, departments, due, oldest, doctors, admitted, { toSign }] =
    await Promise.all([
      collectedToday(db, actor),
      collectionByDay(db, actor, 7),
      collectedByType(db, actor),
      duesTotal(db, actor),
      dues(db, actor, { limit: SHORT }),
      listOpd(db, actor, { date: istDate() }),
      admittedNow(db, actor),
      // Nothing for an owner who is not one of the doctors.
      listSummaryWork(db, actor),
    ]);
  const isNew = doctors.length === 0 && (await listDoctors(db, actor)).length === 0;
  const visits = visitsOf(doctors);
  return (
    <>
      <StatStrip
        label="Today"
        stats={[
          {
            href: '/reports/day-end',
            value: formatINR(collected.reduce((sum, { paise }) => sum + paise, 0)),
            label: 'Collected today',
            detail: collected
              // A line never ends between a mode and its amount.
              .map(({ mode, paise }) => `${MODE_LABELS[mode]}\u00a0${formatINR(paise)}`)
              .join(', '),
          },
          {
            href: '/dues',
            value: formatINR(due.paise),
            label: 'Pending payments',
            detail: due.count === 1 ? '1 bill' : `${due.count} bills`,
          },
          {
            href: '/opd',
            value: visits.booked,
            label: 'OPD visits today',
            detail:
              visits.unpaid.length === 0
                ? undefined
                : visits.unpaid.length === 1
                  ? '1 fee not collected'
                  : `${visits.unpaid.length} fees not collected`,
          },
          { href: '/ipd', value: admitted, label: 'Admitted now' },
        ]}
      />
      <Split
        mode="stack"
        pane={
          <>
            <ShortList
              title="Pending payments"
              seeAll="/dues"
              empty="No bill is waiting for money."
              rows={oldest.map((bill) => ({
                key: bill.id,
                href: `/bills/${bill.id}`,
                name: bill.patientName,
                about: BILL_TYPE_LABELS[bill.type],
                end: formatINR(bill.balancePaise),
              }))}
            />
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
    </>
  );
};

/** Until there is a doctor nobody can book a visit. */
function GettingStarted() {
  const steps = [
    { href: '/settings/doctors', name: 'Doctors', about: 'Their fees and sittings' },
    { href: '/settings/services', name: 'Price lists', about: 'OPD, IPD and lab' },
    { href: '/settings/staff', name: 'Staff', about: 'A login for each person' },
    { href: '/settings/clinic', name: 'Clinic details', about: 'As printed on bills' },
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

const weekday = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'short' });

function Collection({ days }: { days: { date: string; paise: number }[] }) {
  return (
    <section className="min-w-0">
      <h2 className="mb-3">Collection, last 7 days</h2>
      {days.every(({ paise }) => paise === 0) ? (
        <p className="text-quiet">No payments in these days.</p>
      ) : (
        <BarChart
          caption="Collection in rupees, last 7 days"
          bars={days.map(({ date, paise }, i) => ({
            label: i === days.length - 1 ? 'Today' : weekday.format(new Date(date)),
            value: paise,
            text: shortRupees(paise),
          }))}
        />
      )}
    </section>
  );
}

const oneDecimal = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

/** `850`, `27.4k` or, from a lakh on, `1.3L`. */
function shortRupees(paise: number): string {
  const rupees = Math.round(paise / 100);
  if (Math.abs(rupees) >= 100_000) return `${oneDecimal.format(rupees / 100_000)}L`;
  if (Math.abs(rupees) >= 1000) return `${oneDecimal.format(rupees / 1000)}k`;
  return String(rupees);
}

/** How the money of today is shared out. A department that gave back more has no bar. */
function Departments({
  departments,
}: {
  departments: { type: BillType; paise: number }[];
}) {
  const taken = departments.reduce((sum, { paise }) => sum + Math.max(0, paise), 0);
  return (
    <section className="min-w-0">
      <h2 className="mb-2">Today by department</h2>
      {departments.every(({ paise }) => paise === 0) ? (
        <p className="text-quiet">No payments today yet.</p>
      ) : (
        <table className="w-full">
          <caption className="sr-only">Today by department</caption>
          <tbody>
            {departments.map(({ type, paise }) => (
              <tr key={type}>
                <th scope="row" className="py-2 text-left font-normal">
                  {BILL_TYPE_LABELS[type]}
                </th>
                <td className="w-full px-6">
                  <svg aria-hidden="true" width="100%" height={8} className="block">
                    <rect width="100%" height={8} rx={4} className="fill-line-soft" />
                    {paise > 0 && (
                      <rect
                        width={`${(paise / taken) * 100}%`}
                        height={8}
                        rx={4}
                        className="fill-accent"
                      />
                    )}
                  </svg>
                </td>
                <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                  {formatINR(paise)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
