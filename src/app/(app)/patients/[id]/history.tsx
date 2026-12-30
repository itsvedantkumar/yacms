import type { ReactNode } from 'react';
import Link from 'next/link';
import { type Actor, can } from '@/auth/permissions';
import { linkButtonClass, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDay, formatTime } from '@/components/format';
import { PhotoStrip } from '@/components/photo-strip';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { BillRow } from '@/services/bills';
import type { AdmissionRow, VisitRow } from '@/services/patient-history';
import type { PhotoFacts } from '@/services/photos';
import { FeeBadge } from '../../opd/visit-facts';

type Props = {
  actor: Actor;
  patientId: number;
  visits: VisitRow[];
  /** All of them, a photo for each page, the newest first. */
  prescriptions: PhotoFacts[];
  /** The button beside their heading. */
  addPrescription: ReactNode;
  bills: BillRow[];
  admissions: AdmissionRow[];
  /** How many of each to show; the visits and bills hold one more when there are older ones. */
  shown: number;
};

/** Prescriptions, which can always be added; visits, bills and admissions if there are any. */
export function History({
  actor,
  patientId,
  visits,
  prescriptions: photos,
  addPrescription,
  bills,
  admissions,
  shown,
}: Props) {
  const seesAll = can(actor, 'statement.read');
  const prescriptions = [
    ...Map.groupBy(
      photos,
      ({ groupId, writtenOn }) => `${groupId} ${writtenOn}`
    ).values(),
  ];
  const showAll = (rows: unknown[], label: string) =>
    rows.length > shown && (
      <Link
        href={`/patients/${patientId}?all=1`}
        scroll={false}
        className={linkButtonClass}
      >
        {label}
      </Link>
    );
  return (
    <>
      <Section
        title="Prescriptions"
        action={addPrescription}
        more={showAll(prescriptions, 'Show all prescriptions')}
      >
        {prescriptions.length > 0 ? (
          <Prescriptions
            prescriptions={prescriptions.slice(0, shown)}
            canRemove={can(actor, 'photo.remove')}
          />
        ) : (
          <p className="text-quiet">None yet.</p>
        )}
      </Section>
      {visits.length + bills.length + admissions.length === 0 && (
        <EmptyState title={seesAll ? 'No visits or bills yet' : 'No bills yet'}>
          {seesAll
            ? 'Visits, bills and admissions of this patient will be listed here.'
            : 'Your bills for this patient will be listed here.'}
        </EmptyState>
      )}
      {visits.length > 0 && (
        <Section title="Visits" more={showAll(visits, 'Show all visits')}>
          <Visits visits={visits.slice(0, shown)} />
        </Section>
      )}
      {bills.length > 0 && (
        <Section title="Bills" more={showAll(bills, 'Show all bills')}>
          <Bills bills={bills.slice(0, shown)} />
        </Section>
      )}
      {admissions.length > 0 && (
        <Section title="Admissions">
          <Admissions admissions={admissions} canOpen={can(actor, 'admission.manage')} />
        </Section>
      )}
    </>
  );
}

function Section({
  title,
  action,
  more,
  children,
}: {
  title: string;
  /** At the right of the heading. */
  action?: ReactNode;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
      {more}
    </section>
  );
}

function Visits({ visits }: { visits: VisitRow[] }) {
  return (
    <DataTable
      caption="OPD visits"
      rows={visits}
      rowKey={(visit) => visit.id}
      empty={null}
      columns={[
        {
          header: 'Date',
          cell: (visit) => (
            <>
              {formatDay(visit.date)}
              <div className="text-small font-normal text-quiet">
                {formatTime(visit.startTime)}, token {visit.tokenNo}
              </div>
            </>
          ),
        },
        { header: 'Doctor', cell: (visit) => visit.doctorName },
        {
          header: 'Visit',
          cell: (visit) => (visit.visitType === 'new' ? 'New' : 'Follow-up'),
        },
        { header: 'Bill', cell: (visit) => <VisitBill visit={visit} /> },
      ]}
    />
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

function Prescriptions({
  prescriptions,
  canRemove,
}: {
  /** The pages of each. */
  prescriptions: PhotoFacts[][];
  canRemove: boolean;
}) {
  return (
    <DataTable
      caption="Prescriptions"
      rows={prescriptions}
      rowKey={([first]) => first!.id}
      empty={null}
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
                canRemove={canRemove}
              />
            </div>
          ),
        },
      ]}
    />
  );
}

function Bills({ bills }: { bills: BillRow[] }) {
  return (
    <DataTable
      caption="Bills"
      rows={bills}
      rowKey={(bill) => bill.id}
      rowHref={(bill) => `/bills/${bill.id}`}
      empty={null}
      columns={[
        {
          header: 'Bill',
          cell: (bill) => (
            <>
              <span className="whitespace-nowrap">{bill.billNo}</span>
              <div className="text-small font-normal text-quiet">
                {formatDay(istDate(bill.createdAt))}
              </div>
            </>
          ),
        },
        { header: 'For', cell: (bill) => BILL_TYPE_LABELS[bill.type] },
        { header: 'Status', cell: (bill) => <BillStatusBadge bill={bill} /> },
        { header: 'Total', isNumber: true, cell: (bill) => formatINR(bill.totalPaise) },
        {
          header: 'Balance',
          isNumber: true,
          cell: (bill) => formatINR(bill.balancePaise),
        },
      ]}
    />
  );
}

function Admissions({
  admissions,
  canOpen,
}: {
  admissions: AdmissionRow[];
  canOpen: boolean;
}) {
  return (
    <DataTable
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
      ]}
    />
  );
}
