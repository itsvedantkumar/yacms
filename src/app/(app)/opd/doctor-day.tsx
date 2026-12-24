import { LinkButton } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { ageAndSex, formatTime } from '@/components/format';
import { Notice } from '@/components/notice';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { formatINR } from '@/domain/money';
import type { OpdDoctor, Visit } from '@/services/appointments';
import { countBooked, patientsAre } from './booked';
import { opdHref } from './opd-href';
import { PhoneNumber, VISIT_TYPE_LABELS } from './visit-facts';

type Props = {
  doctor: OpdDoctor;
  date: string;
  /** The visit that is open beside the list. */
  visitId?: number;
};

/** One doctor's sittings of the day, each with its visits by token. */
export function DoctorDay({ doctor, date, visitId }: Props) {
  const { name, isAway, sittings } = doctor;
  const booked = countBooked(sittings);
  return (
    <>
      {isAway && booked > 0 && (
        <Notice>
          {patientsAre(booked)} booked on this day. Call them and move each visit.
        </Notice>
      )}
      {sittings.map((sitting) => {
        const time = `${formatTime(sitting.startTime)} to ${formatTime(sitting.endTime)}`;
        const taken = countBooked([sitting]);
        return (
          <section key={sitting.id} aria-label={`${name}, ${time}`}>
            <div className="mb-2 flex min-h-control items-center gap-3 tabular-nums">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                <h2>{time}</h2>
                <span className="text-quiet">
                  {taken} of {sitting.maxPatients} booked
                </span>
                {isAway && <StatusBadge tone="bad">Doctor away</StatusBadge>}
              </div>
              {taken > 0 && (
                <LinkButton
                  href={`/opd/sittings/${sitting.id}/print?date=${date}`}
                  variant="quiet"
                  icon="print"
                  className="-mr-3"
                >
                  Print list
                </LinkButton>
              )}
            </div>
            <VisitTable
              visits={sitting.visits}
              isAway={isAway}
              visitId={visitId}
              hrefOf={(visit) => opdHref({ date, doctor: doctor.id, visit: visit.id })}
            />
          </section>
        );
      })}
    </>
  );
}

/** Where the table is narrow, two of its columns stand below the name instead. */
const OWN_COLUMN = 'hidden phone:hidden @6xl/main:table-cell';
const BELOW_NAME = '@6xl/main:hidden';

function VisitTable({
  visits,
  isAway,
  visitId,
  hrefOf,
}: {
  visits: Visit[];
  isAway: boolean;
  visitId?: number;
  hrefOf: (visit: Visit) => string;
}) {
  const mustCall = ({ status }: Visit) => isAway && status === 'booked';
  return (
    <DataTable
      caption="Visits by token"
      rows={visits}
      rowKey={(visit) => visit.id}
      rowHref={hrefOf}
      isCurrent={(visit) => visit.id === visitId}
      isStruck={(visit) => visit.status === 'cancelled'}
      empty={<p className="text-quiet">No visits booked.</p>}
      columns={[
        {
          header: 'Token',
          cell: ({ tokenNo, patient }) => (
            <span className="tabular-nums">
              <span className="phone:mr-2">{tokenNo}</span>{' '}
              {/* Names the row: on a phone for everyone, else for screen readers. */}
              <span className="wide:sr-only">{patient.name}</span>
            </span>
          ),
        },
        {
          header: 'Patient',
          cell: (visit) => (
            <>
              <div className="font-semibold wrap-anywhere phone:hidden">
                {visit.patient.name}
              </div>
              <div className="text-small text-quiet tabular-nums">
                {visit.patient.uhid}
                <span className={BELOW_NAME}>
                  , {ageAndSex(visit.patient)}
                  {!mustCall(visit) && visit.patient.phone && `, ${visit.patient.phone}`}
                </span>
              </div>
              {mustCall(visit) && (
                <div className={BELOW_NAME}>
                  <PhoneNumber phone={visit.patient.phone} mustCall />
                </div>
              )}
            </>
          ),
        },
        {
          header: 'Age, sex',
          className: OWN_COLUMN,
          cell: ({ patient }) => (
            <span className="whitespace-nowrap">{ageAndSex(patient)}</span>
          ),
        },
        {
          header: 'Phone',
          className: OWN_COLUMN,
          cell: (visit) =>
            visit.patient.phone ? (
              <PhoneNumber phone={visit.patient.phone} mustCall={mustCall(visit)} />
            ) : (
              <span className="whitespace-nowrap text-quiet">Not given</span>
            ),
        },
        {
          header: 'Visit',
          cell: ({ visitType }) => (
            <span className="whitespace-nowrap">{VISIT_TYPE_LABELS[visitType]}</span>
          ),
        },
        {
          header: 'Fee',
          isNumber: true,
          cell: ({ status, bill, feePaise }) =>
            status === 'cancelled' ? null : formatINR(bill ? bill.totalPaise : feePaise),
        },
        { header: 'Status', cell: (visit) => <VisitStatus visit={visit} /> },
      ]}
    />
  );
}

function VisitStatus({ visit: { status, bill, cancelReason } }: { visit: Visit }) {
  if (status === 'cancelled') {
    return (
      <>
        <StatusBadge tone="quiet">Cancelled</StatusBadge>
        <div>
          {/* The line through the row stops at an inline block. */}
          <span className="inline-block text-small tabular-nums">{cancelReason}</span>
        </div>
      </>
    );
  }
  if (bill) return <BillStatusBadge bill={bill} />;
  return <StatusBadge tone="warn">Fee not collected</StatusBadge>;
}
