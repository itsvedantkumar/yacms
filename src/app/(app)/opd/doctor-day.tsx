import Link from 'next/link';
import { LinkButton, linkButtonClass, linkClass } from '@/components/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table';
import { formatTime } from '@/components/format';
import { Notice } from '@/components/notice';
import { PatientLines } from '@/components/patients/patient-hit';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { formatINR } from '@/domain/money';
import type { OpdDoctor, Visit } from '@/services/appointments';
import type { Service } from '@/services/catalog';
import { changeDoctorAway } from './actions';
import { CancelVisitButton } from './cancel-visit-button';
import { CollectFeeButton } from './collect-fee-button';
import { QUIET_BUTTON } from './quiet-button';
import { UndoAwayButton } from './undo-away-button';

type Props = {
  doctor: OpdDoctor;
  date: string;
  isPast: boolean;
  services: Service[];
};

/** One doctor's sittings of the day, each with its visits by token. */
export function DoctorDay({ doctor, date, isPast, services }: Props) {
  const { id: doctorId, name, speciality, isAway, sittings } = doctor;
  const booked = sittings.reduce((sum, sitting) => sum + countBooked(sitting.visits), 0);
  const patients = booked === 1 ? '1 patient is' : `${booked} patients are`;
  return (
    <section aria-label={name}>
      <div className="mb-2 flex min-h-12 items-start justify-between gap-x-3 md:items-center">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 max-md:pt-2.5">
          <h2 className="min-w-0 wrap-break-word">{name}</h2>
          <span className="text-small text-quiet">{speciality}</span>
          {isAway && <StatusBadge tone="bad">Doctor away</StatusBadge>}
        </div>
        {!isPast &&
          (isAway ? (
            <UndoAwayButton doctorId={doctorId} date={date} />
          ) : (
            <ConfirmDialog
              trigger="Mark doctor away"
              triggerClassName={`${QUIET_BUTTON} -mr-3 shrink-0`}
              title={`${name} is away?`}
              confirmLabel="Yes, doctor is away"
              action={changeDoctorAway}
              input={{ doctorId, date, isAway: true }}
            >
              <p>
                No more visits can be booked for this day.
                {booked > 0 &&
                  ` ${patients} already booked. The list shows whom to call and move to another day.`}
              </p>
            </ConfirmDialog>
          ))}
      </div>
      {isAway && booked > 0 && (
        <div className="mb-3">
          <Notice>{patients} booked on this day. Call them and move each visit.</Notice>
        </div>
      )}
      <div className="space-y-4">
        {sittings.map(({ id, startTime, endTime, maxPatients, visits }) => (
          <div key={id}>
            <h3 className="mb-2 flex min-h-11 flex-wrap items-center gap-x-3 tabular-nums">
              <span className="font-semibold">
                {formatTime(startTime)} to {formatTime(endTime)}
              </span>
              <span className="text-quiet">
                {countBooked(visits)} of {maxPatients} booked
              </span>
              {countBooked(visits) > 0 && (
                <Link
                  href={`/opd/sittings/${id}/print?date=${date}`}
                  className={`text-small ${linkButtonClass}`}
                >
                  Print list
                </Link>
              )}
            </h3>
            <VisitTable visits={visits} services={services} isAway={isAway} />
          </div>
        ))}
      </div>
    </section>
  );
}

const countBooked = (visits: Visit[]) =>
  visits.filter(({ status }) => status === 'booked').length;

function VisitTable({
  visits,
  services,
  isAway,
}: {
  visits: Visit[];
  services: Service[];
  isAway: boolean;
}) {
  return (
    <DataTable
      caption="Visits by token"
      rows={visits}
      rowKey={(visit) => visit.id}
      isStruck={(visit) => visit.status === 'cancelled'}
      empty={
        <p className="rounded-[10px] border border-line bg-white px-4 py-3 text-quiet">
          No visits booked.
        </p>
      }
      columns={[
        {
          header: 'Token and patient',
          cell: ({ tokenNo, patient, status }) => (
            <div className="flex gap-4">
              <span className="min-w-8 text-[22px]/[26px] font-[650] tabular-nums">
                {tokenNo}
              </span>
              <div className="min-w-0">
                <Link href={`/patients/${patient.id}`} className="hover:text-accent">
                  <PatientLines
                    patient={isAway ? { ...patient, phone: null } : patient}
                  />
                </Link>
                {isAway && status === 'booked' && <PhoneToCall phone={patient.phone} />}
              </div>
            </div>
          ),
        },
        { header: 'Visit and fee', cell: (visit) => <FeeStatus visit={visit} /> },
        {
          header: 'Action',
          isNumber: true, // for its place at the right edge
          cell: (visit) =>
            visit.status === 'cancelled' ? null : (
              <div className="flex flex-wrap items-center justify-end gap-2 lg:flex-nowrap">
                {!visit.bill && !isAway && (
                  <CollectFeeButton visit={visit} services={services} />
                )}
                <div className="-mr-3 flex items-center gap-2">
                  <LinkButton
                    href={`/opd/${visit.id}/move`}
                    aria-label={`Move visit of ${visit.patient.name}`}
                    className={isAway ? '' : `${QUIET_BUTTON} text-accent`}
                  >
                    Move
                  </LinkButton>
                  <CancelVisitButton visit={visit} />
                </div>
              </div>
            ),
        },
      ]}
    />
  );
}

function PhoneToCall({ phone }: { phone: string | null }) {
  if (!phone) return <p className="text-small text-quiet">No phone number</p>;
  return (
    <a href={`tel:+91${phone}`} className={`${linkButtonClass} tabular-nums`}>
      Call {phone}
    </a>
  );
}

function FeeStatus({
  visit: { status, visitType, bill, feePaise, cancelReason },
}: {
  visit: Visit;
}) {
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
  return (
    <>
      <span className="mr-2 whitespace-nowrap tabular-nums">
        {visitType === 'new' ? 'New visit' : 'Follow-up'},{' '}
        {formatINR(bill ? bill.totalPaise : feePaise)}
      </span>
      {bill ? (
        <>
          <BillStatusBadge bill={bill} />
          <div className="text-small whitespace-nowrap">
            <Link href={`/bills/${bill.id}`} className={linkClass}>
              {bill.billNo}
            </Link>
          </div>
        </>
      ) : (
        <StatusBadge tone="warn">Fee not collected</StatusBadge>
      )}
    </>
  );
}
