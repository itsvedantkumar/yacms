import type { ReactNode } from 'react';
import Link from 'next/link';
import { type Actor, can } from '@/auth/permissions';
import { Avatar } from '@/components/avatar';
import { linkButtonClass, linkClass } from '@/components/button';
import { type Column, DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDay, formatTime } from '@/components/format';
import { Panel } from '@/components/panel';
import { PhotoStrip } from '@/components/photo-strip';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { BillRow } from '@/services/bills';
import type { AdmissionRow, VisitRow } from '@/services/patient-history';
import type { PayoutSplit } from '@/services/payouts';
import type { PhotoFacts } from '@/services/photos';
import { PayoutRows } from '../../ipd/payout-rows';
import { FeeBadge, VISIT_TYPE_LABELS } from '../../opd/visit-facts';

type Props = {
  actor: Actor;
  patientId: number;
  /** All of them, a photo for each page, the newest first. */
  prescriptions: PhotoFacts[];
  /** The button beside their heading. */
  addPrescription: ReactNode;
  visits: VisitRow[];
  bills: BillRow[];
  admissions: AdmissionRow[];
  /** By admission. Null without any, and for those who may not see them. */
  payouts: { splits: Map<number, PayoutSplit>; clinicName: string } | null;
  /** How many of each to show. */
  shown: number;
};

/** Prescriptions, which can always be added; bills and admissions if there are any. */
export function History({
  actor,
  patientId,
  prescriptions: photos,
  addPrescription,
  visits,
  bills,
  admissions,
  payouts,
  shown,
}: Props) {
  const seesAll = can(actor, 'statement.read');
  const prescriptions = [
    ...Map.groupBy(
      photos,
      ({ groupId, writtenOn }) => `${groupId} ${writtenOn}`
    ).values(),
  ];
  return (
    <>
      <DataTable
        title="Prescriptions"
        caption="Prescriptions"
        actions={addPrescription}
        rows={prescriptions.slice(0, shown)}
        rowKey={([first]) => first!.id}
        empty={<p className="text-quiet">None yet.</p>}
        columns={[
          {
            header: 'Written on',
            // Level with the top of the photos; the heading stays in the middle of its row.
            className: 'wide:w-54 wide:in-[tbody]:align-top',
            cell: ([first]) => (
              <div className="wide:py-1.5">
                {formatDay(first!.writtenOn!)}
                <div className="text-small font-normal text-quiet">
                  Added by {first!.sentBy}
                  {first!.linkLabel && ` through ${first!.linkLabel}`}
                </div>
              </div>
            ),
          },
          {
            header: 'Photos',
            isLong: true,
            // On a phone they stand right below the date and need no label.
            className: 'phone:before:hidden',
            cell: (pages) => (
              <div className="py-1.5">
                <PhotoStrip
                  photos={pages}
                  label={`Prescription of ${formatDay(pages[0]!.writtenOn!)}`}
                  size="thumb"
                  canRemove={can(actor, 'photo.remove')}
                />
              </div>
            ),
          },
        ]}
        more={
          prescriptions.length > shown && (
            <ShowAll patientId={patientId} what="prescriptions" />
          )
        }
      />
      {visits.length + bills.length + admissions.length === 0 && (
        <EmptyState title={seesAll ? 'No visits or bills yet' : 'No bills yet'}>
          {seesAll
            ? 'Visits, bills and admissions of this patient will be listed here.'
            : 'Your bills for this patient will be listed here.'}
        </EmptyState>
      )}
      {bills.length > 0 && (
        <Bills
          bills={bills.slice(0, shown)}
          more={bills.length > shown && <ShowAll patientId={patientId} what="bills" />}
        />
      )}
      {admissions.length > 0 && (
        <Admissions
          admissions={admissions}
          payouts={payouts}
          canOpen={can(actor, 'admission.manage')}
        />
      )}
    </>
  );
}

function ShowAll({ patientId, what }: { patientId: number; what: string }) {
  return (
    <Link
      href={`/patients/${patientId}?all=1`}
      scroll={false}
      className={linkButtonClass}
    >
      Show all {what}
    </Link>
  );
}

/** In the side column: at which doctor, when, and the bill of each. */
export function Visits({
  patientId,
  visits,
  shown,
}: Pick<Props, 'patientId' | 'visits' | 'shown'>) {
  if (visits.length === 0) return null;
  return (
    <Panel title="Visits">
      <ul className="-my-2" aria-label="OPD visits">
        {visits.slice(0, shown).map((visit) => (
          <li
            key={visit.id}
            className="flex gap-3 border-line py-3 not-first:border-t first:pt-1"
          >
            <Avatar id={visit.doctorId} name={visit.doctorName} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 font-medium wrap-anywhere">{visit.doctorName}</p>
                <span className="text-small whitespace-nowrap text-quiet tabular-nums">
                  Token {visit.tokenNo}
                </span>
              </div>
              <p className="text-small text-quiet tabular-nums">
                {formatDay(visit.date)}, {formatTime(visit.startTime)}
              </p>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-small text-quiet">
                {VISIT_TYPE_LABELS[visit.visitType]}
                <VisitBill visit={visit} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {visits.length > shown && (
        <div className="mt-1 -mb-3">
          <ShowAll patientId={patientId} what="visits" />
        </div>
      )}
    </Panel>
  );
}

function VisitBill({ visit }: { visit: VisitRow }) {
  if (visit.status === 'cancelled') {
    return <StatusBadge tone="quiet">Cancelled</StatusBadge>;
  }
  if (visit.billId === null) {
    return <FeeBadge feePaise={visit.feePaise} />;
  }
  return (
    <Link href={`/bills/${visit.billId}`} className={`${linkClass} whitespace-nowrap`}>
      {visit.billNo}
    </Link>
  );
}

function Bills({ bills, more }: { bills: BillRow[]; more: ReactNode }) {
  return (
    <DataTable
      title="Bills"
      caption="Bills"
      rows={bills}
      rowKey={(bill) => bill.id}
      rowHref={(bill) => `/bills/${bill.id}`}
      empty={null}
      more={more}
      columns={[
        {
          header: 'Bill',
          cell: (bill) => (
            <>
              <span className="whitespace-nowrap">{bill.billNo}</span>
              {/* On a phone in place of two columns. */}
              <div className="text-small font-normal text-quiet wide:hidden">
                {BILL_TYPE_LABELS[bill.type]}, {formatDay(istDate(bill.createdAt))}
              </div>
            </>
          ),
        },
        {
          header: 'Date',
          className: 'phone:hidden',
          cell: (bill) => (
            <span className="whitespace-nowrap tabular-nums">
              {formatDay(istDate(bill.createdAt))}
            </span>
          ),
        },
        {
          header: 'For',
          className: 'phone:hidden',
          cell: (bill) => BILL_TYPE_LABELS[bill.type],
        },
        { header: 'Total', isNumber: true, cell: (bill) => formatINR(bill.totalPaise) },
        {
          header: 'Balance',
          isNumber: true,
          cell: ({ balancePaise }) => (
            <span className={balancePaise === 0 ? '' : 'font-medium text-warn'}>
              {formatINR(balancePaise)}
            </span>
          ),
        },
        {
          header: 'Status',
          className: 'wide:text-right',
          cell: (bill) => <BillStatusBadge bill={bill} />,
        },
      ]}
    />
  );
}

function Admissions({
  admissions,
  payouts,
  canOpen,
}: Pick<Props, 'admissions' | 'payouts'> & { canOpen: boolean }) {
  return (
    <DataTable
      title="Admissions"
      caption="Admissions"
      rows={admissions}
      rowKey={(admission) => admission.id}
      rowHref={canOpen ? ({ id }) => `/ipd/${id}` : undefined}
      empty={null}
      columns={[
        {
          header: 'Admission',
          cell: ({ ipNo }) => <span className="whitespace-nowrap">{ipNo}</span>,
        },
        {
          header: 'Admitted',
          cell: (admission) => formatDay(istDate(admission.admittedAt)),
        },
        {
          header: 'Discharged',
          cell: ({ dischargedAt }) =>
            dischargedAt ? (
              formatDay(istDate(dischargedAt))
            ) : (
              <StatusBadge tone="good">Admitted now</StatusBadge>
            ),
        },
        {
          header: 'Doctor',
          cell: ({ doctorName, room }) => (
            <>
              {doctorName}
              {room && <div className="text-small text-quiet">{room}</div>}
            </>
          ),
        },
        ...(payouts ? [payoutColumn(payouts)] : []),
      ]}
    />
  );
}

const payoutColumn = ({
  splits,
  clinicName,
}: NonNullable<Props['payouts']>): Column<AdmissionRow> => ({
  header: 'Payout split',
  isLong: true,
  // With room for a name beside its amount.
  className: 'wide:w-64 print:hidden',
  cell: ({ id }) => {
    const split = splits.get(id);
    return split && <PayoutRows split={split} clinicName={clinicName} />;
  },
});
