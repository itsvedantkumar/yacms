import Link from 'next/link';
import { ShareButtons } from '@/app/(app)/bills/[id]/share-buttons';
import { type Actor, can } from '@/auth/permissions';
import { LinkButton, linkButtonClass, linkClass } from '@/components/button';
import { formatDay, formatTime } from '@/components/format';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { WelcomeButton } from '@/components/patients/message-buttons';
import { PatientLines } from '@/components/patients/patient-hit';
import { StartButton } from '@/components/start-button';
import { BillStatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { Visit } from '@/services/appointments';
import { mayWelcome } from '@/services/patients';
import { dayLabel } from '../day-label';
import { FeeForOwner } from '../fee-for-owner';
import { opdHref } from '../opd-href';
import { FeeBadge } from '../visit-facts';

/** The token, to tell or hand to the patient, and what comes next. */
export function VisitBooked({
  actor,
  visit,
  movedFrom,
}: {
  actor: Actor;
  visit: Visit;
  /** The day it was on before, whose list may hold more patients to call. */
  movedFrom?: string;
}) {
  const { bill, patient, doctor } = visit;
  const isFeeDue = !bill && visit.feePaise > 0;
  const mayBill = can(actor, 'bill.create.opd');
  const canCollect = isFeeDue && mayBill && !movedFrom;
  return (
    <Page
      title={movedFrom ? 'Visit moved' : 'Visit booked'}
      actions={
        <StartButton
          actor={actor}
          href="/opd/new"
          isMain={!movedFrom && !bill && !canCollect}
        />
      }
      width="form"
    >
      <Panel className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 tabular-nums">
          <p className="text-display font-semibold">Token {visit.tokenNo}</p>
          <div>
            <p className="font-semibold">{doctor.name}</p>
            <p>
              {dayLabel(visit.date, istDate())},{' '}
              <span className="whitespace-nowrap">{formatTime(visit.startTime)}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-y border-line py-4">
          <PatientLines patient={patient} />
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <span className="font-semibold">
              {formatINR(bill ? bill.totalPaise : visit.feePaise)}
            </span>
            {bill ? (
              <>
                <BillStatusBadge bill={bill} />
                <Link
                  href={`/bills/${bill.id}`}
                  className={`${linkClass} whitespace-nowrap`}
                >
                  {bill.billNo}
                </Link>
              </>
            ) : (
              (mayBill || !isFeeDue) && <FeeBadge feePaise={visit.feePaise} />
            )}
          </p>
        </div>
        <div className="grid gap-2 empty:hidden sm:flex sm:flex-wrap sm:*:grow">
          {isFeeDue && !mayBill && (
            <div className="basis-full">
              <FeeForOwner />
            </div>
          )}
          {movedFrom && (
            <LinkButton
              href={opdHref({ date: movedFrom, doctor: doctor.id })}
              variant="primary"
              className="basis-full"
            >
              Back to the list of {formatDay(movedFrom)}
            </LinkButton>
          )}
          {bill && (
            <>
              <LinkButton
                href={`/bills/${bill.id}/print`}
                variant={movedFrom ? 'secondary' : 'primary'}
                icon="print"
              >
                Print
              </LinkButton>
              <ShareButtons billId={bill.id} hasPhone={patient.phone !== null} />
            </>
          )}
          {canCollect && (
            <LinkButton
              href={opdHref({ date: visit.date, doctor: doctor.id, visit: visit.id })}
              variant="primary"
            >
              Collect {formatINR(visit.feePaise)}
            </LinkButton>
          )}
          {mayWelcome(actor, patient) && (
            <WelcomeButton
              patientId={patient.id}
              className={canCollect ? '' : 'basis-full'}
            />
          )}
        </div>
      </Panel>
      {!movedFrom && (
        <Link
          href={opdHref({ date: visit.date, doctor: doctor.id })}
          className={linkButtonClass}
        >
          See the OPD list
        </Link>
      )}
    </Page>
  );
}
