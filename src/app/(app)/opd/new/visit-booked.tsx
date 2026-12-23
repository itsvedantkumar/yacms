import Link from 'next/link';
import { ShareButtons } from '@/app/(app)/bills/[id]/share-buttons';
import { LinkButton, linkButtonClass, linkClass } from '@/components/button';
import { formatDay, formatTime } from '@/components/format';
import { Panel } from '@/components/panel';
import { PatientLines } from '@/components/patients/patient-hit';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { Visit } from '@/services/appointments';
import type { Service } from '@/services/catalog';
import { CollectFeeButton } from '../collect-fee-button';
import { dayLabel } from '../day-label';

/** The token, to tell or hand to the patient, and what comes next. */
export function VisitBooked({
  visit,
  services,
  movedFrom,
}: {
  visit: Visit;
  services: Service[];
  /** The day it was on before, whose list may hold more patients to call. */
  movedFrom?: string;
}) {
  const { bill, patient, doctor } = visit;
  return (
    <div className="mx-auto max-w-lg md:pt-4">
      <Panel className="space-y-5">
        <div className="text-center">
          <h1 className="text-quiet">{movedFrom ? 'Visit moved' : 'Visit booked'}</h1>
          <p className="my-2 text-[56px]/[64px] font-[650] tabular-nums">
            Token {visit.tokenNo}
          </p>
          <p className="font-semibold">{doctor.name}</p>
          <p className="tabular-nums">
            {dayLabel(visit.date, istDate())},{' '}
            <span className="whitespace-nowrap">{formatTime(visit.startTime)}</span>
          </p>
        </div>
        <div className="space-y-3 border-y border-line py-4">
          <PatientLines patient={patient} />
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <span>{formatINR(bill ? bill.totalPaise : visit.feePaise)}</span>
            {bill ? (
              <>
                <BillStatusBadge bill={bill} />
                <Link href={`/bills/${bill.id}`} className={`text-small ${linkClass}`}>
                  {bill.billNo}
                </Link>
              </>
            ) : (
              <StatusBadge tone="warn">Fee not collected</StatusBadge>
            )}
          </p>
        </div>
        <div className="grid gap-2">
          {movedFrom ? (
            <>
              <LinkButton href={`/opd?date=${movedFrom}`} variant="primary">
                Back to the list of {formatDay(movedFrom)}
              </LinkButton>
              {bill && (
                <>
                  <LinkButton href={`/bills/${bill.id}/print`}>Print</LinkButton>
                  <ShareButtons billId={bill.id} hasPhone={patient.phone !== null} />
                </>
              )}
            </>
          ) : bill ? (
            <>
              <LinkButton href={`/bills/${bill.id}/print`} variant="primary">
                Print
              </LinkButton>
              <LinkButton href="/opd/new">New visit</LinkButton>
              <ShareButtons billId={bill.id} hasPhone={patient.phone !== null} />
            </>
          ) : (
            <>
              <LinkButton href="/opd/new" variant="primary">
                New visit
              </LinkButton>
              <CollectFeeButton visit={visit} services={services} />
            </>
          )}
        </div>
        {!movedFrom && (
          <p className="text-center">
            <Link href={`/opd?date=${visit.date}`} className={linkButtonClass}>
              See the OPD list
            </Link>
          </p>
        )}
      </Panel>
    </div>
  );
}
