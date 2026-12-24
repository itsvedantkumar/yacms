import Link from 'next/link';
import { ShareButtons } from '@/app/(app)/bills/[id]/share-buttons';
import { LinkButton, linkClass } from '@/components/button';
import { ageAndSex, formatTime } from '@/components/format';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { TakePaymentButton } from '@/components/payments/money-dialogs';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { formatINR } from '@/domain/money';
import type { Visit } from '@/services/appointments';
import type { Service } from '@/services/catalog';
import { CancelVisitButton } from './cancel-visit-button';
import { CollectFeeForm } from './collect-fee-form';
import { shortDay } from './day-label';
import { PhoneNumber, VISIT_TYPE_LABELS } from './visit-facts';

type Props = {
  visit: Visit;
  services: Service[];
  today: string;
  isAway: boolean;
};

/** One visit: who it is, its fee or its bill, and what else can be done with it. */
export function VisitPane({ visit, services, today, isAway }: Props) {
  const { patient, bill, doctor } = visit;
  const isCancelled = visit.status === 'cancelled';
  return (
    <section aria-label={`Visit of ${patient.name}`} className="space-y-5">
      <div className="text-quiet tabular-nums">
        <p>
          Token {visit.tokenNo}, {doctor.name}, {shortDay(visit.date, today)},{' '}
          <span className="whitespace-nowrap">{formatTime(visit.startTime)}</span>
        </p>
        <h2 className="text-title wrap-break-word">
          <Link href={`/patients/${patient.id}`} className={linkClass}>
            {patient.name}
          </Link>
        </h2>
        <p>
          {patient.uhid}, {ageAndSex(patient)}
        </p>
        <p>
          <PhoneNumber phone={patient.phone} mustCall={isAway && !isCancelled} />
        </p>
      </div>
      {isCancelled ? (
        <div className="space-y-1">
          <StatusBadge tone="quiet">Cancelled</StatusBadge>
          <p className="wrap-break-word">{visit.cancelReason}</p>
        </div>
      ) : (
        <>
          {isAway && (
            <Notice>
              The doctor is away on this day. Call the patient and move the visit.
            </Notice>
          )}
          {bill ? (
            <VisitBill visit={visit} bill={bill} />
          ) : (
            !isAway && <CollectFeeForm visit={visit} services={services} />
          )}
          <div className="grid grid-cols-2 gap-2">
            <LinkButton
              href={`/opd/${visit.id}/move`}
              variant={isAway ? 'primary' : 'secondary'}
            >
              Move visit
            </LinkButton>
            <CancelVisitButton visit={visit} />
          </div>
        </>
      )}
    </section>
  );
}

function VisitBill({ visit, bill }: { visit: Visit; bill: NonNullable<Visit['bill']> }) {
  const canPay = bill.status === 'issued' && !bill.onIpdAccount && bill.balancePaise > 0;
  return (
    <>
      <Panel className="space-y-3 tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <Link href={`/bills/${bill.id}`} className={linkClass}>
            {bill.billNo}
          </Link>
          <BillStatusBadge bill={bill} />
        </div>
        <p className="flex justify-between gap-4">
          <span>{VISIT_TYPE_LABELS[visit.visitType]}</span>
          <span className="font-semibold">{formatINR(bill.totalPaise)}</span>
        </p>
        {canPay && (
          <p className="flex justify-between gap-4 font-semibold">
            <span>Balance due</span>
            <span>{formatINR(bill.balancePaise)}</span>
          </p>
        )}
      </Panel>
      <div className="grid gap-2">
        {canPay && (
          <TakePaymentButton target={{ billId: bill.id }} duePaise={bill.balancePaise} />
        )}
        <LinkButton href={`/bills/${bill.id}/print`} icon="print">
          Print
        </LinkButton>
        <ShareButtons billId={bill.id} hasPhone={visit.patient.phone !== null} />
      </div>
    </>
  );
}
