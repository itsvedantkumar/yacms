import type { ReactNode } from 'react';
import Link from 'next/link';
import { type Actor, can } from '@/auth/permissions';
import { linkButtonClass, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDay, formatTime } from '@/components/format';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { BillRow } from '@/services/bills';
import type { AdmissionRow, VisitRow } from '@/services/patient-history';

type Props = {
  actor: Actor;
  patientId: number;
  visits: VisitRow[];
  bills: BillRow[];
  admissions: AdmissionRow[];
  /** Visits and bills to show; the lists hold one more when there are older ones. */
  shown: number;
};

/** Visits, bills and admissions, as far as there are any. */
export function History({ actor, patientId, visits, bills, admissions, shown }: Props) {
  if (visits.length + bills.length + admissions.length === 0) {
    return (
      <EmptyState title="Nothing here yet">
        {can(actor, 'statement.read')
          ? 'Visits, bills and admissions of this patient will be listed here.'
          : 'Your bills for this patient will be listed here.'}
      </EmptyState>
    );
  }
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
    <div className="grid min-w-0 gap-6">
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
    </div>
  );
}

function Section({
  title,
  more,
  children,
}: {
  title: string;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0">
      <h2 className="mb-3">{title}</h2>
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
    return <StatusBadge tone="warn">Fee not collected</StatusBadge>;
  }
  return (
    <Link href={`/bills/${visit.billId}`} className={linkClass}>
      {visit.billNo}
    </Link>
  );
}

function Bills({ bills }: { bills: BillRow[] }) {
  return (
    <DataTable
      caption="Bills"
      rows={bills}
      rowKey={(bill) => bill.id}
      empty={null}
      columns={[
        {
          header: 'Bill',
          cell: (bill) => (
            <Link href={`/bills/${bill.id}`} className={linkClass}>
              {bill.billNo}
            </Link>
          ),
        },
        { header: 'Date', cell: (bill) => formatDay(istDate(bill.createdAt)) },
        { header: 'For', cell: (bill) => BILL_TYPE_LABELS[bill.type] },
        { header: 'Status', cell: (bill) => <BillStatusBadge bill={bill} /> },
        { header: 'Total', isNumber: true, cell: (bill) => formatINR(bill.totalPaise) },
        {
          header: 'Balance',
          isNumber: true,
          cell: (bill) => (bill.balancePaise > 0 ? formatINR(bill.balancePaise) : null),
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
      empty={null}
      columns={[
        {
          header: 'Admission',
          cell: ({ id, ipNo }) =>
            canOpen ? (
              <Link href={`/ipd/${id}`} className={`whitespace-nowrap ${linkClass}`}>
                {ipNo}
              </Link>
            ) : (
              ipNo
            ),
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
              <StatusBadge tone="warn">Admitted now</StatusBadge>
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
