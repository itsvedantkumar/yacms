import type { Metadata } from 'next';
import Link from 'next/link';
import { can } from '@/auth/permissions';
import { requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { type Column, DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ageAndSex, formatDay } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { BillStatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import {
  type AdmittedRow,
  type DischargedRow,
  listAdmitted,
  listDischarged,
} from '@/services/admissions';
import { daysLabel } from './days-label';

export const metadata: Metadata = { title: 'Admitted patients' };

const RECENT = 20;

export default async function AdmittedPage() {
  const actor = await requirePermission('admission.list');
  const db = await getDb();
  const admitted = await listAdmitted(db, actor);
  // Pharmacy and lab only need to know who is here.
  const isDesk = can(actor, 'admission.manage');
  const discharged = isDesk ? await listDischarged(db, actor, { limit: RECENT }) : [];
  return (
    <>
      <PageHeader title="Admitted patients">
        {isDesk && (
          <LinkButton href="/ipd/new" variant="primary">
            Admit patient
          </LinkButton>
        )}
      </PageHeader>
      <DataTable
        caption="Admitted patients"
        rows={admitted}
        rowKey={(row) => row.id}
        columns={isDesk ? [...stayColumns(true), ...MONEY_COLUMNS] : stayColumns(false)}
        empty={
          <EmptyState title="Nobody is admitted now">
            {isDesk && 'Use “Admit patient” when someone comes in.'}
          </EmptyState>
        }
      />
      {discharged.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3">Recently discharged</h2>
          <DataTable
            caption="Recently discharged"
            rows={discharged}
            rowKey={(row) => row.id}
            columns={DISCHARGED_COLUMNS}
            empty={null}
          />
        </section>
      )}
    </>
  );
}

function PatientCell({
  row,
  isLink,
}: {
  row: Pick<AdmittedRow, 'id' | 'ipNo' | 'patient'>;
  isLink: boolean;
}) {
  const { name, uhid } = row.patient;
  return (
    // A very long name breaks rather than push the money off a tablet.
    <div className="wrap-anywhere">
      {isLink ? (
        <Link href={`/ipd/${row.id}`} className={linkClass}>
          {name}
        </Link>
      ) : (
        name
      )}
      <div className="text-small font-normal text-quiet">
        {uhid}, {ageAndSex(row.patient)}
      </div>
    </div>
  );
}

function stayColumns(isLink: boolean): Column<AdmittedRow>[] {
  return [
    { header: 'Patient', cell: (row) => <PatientCell row={row} isLink={isLink} /> },
    {
      header: 'Room and doctor',
      cell: (row) => (
        <div className="md:min-w-36">
          {row.room}
          <div className="text-small text-quiet">{row.doctorName}</div>
        </div>
      ),
    },
    {
      header: 'Admitted',
      cell: (row) => (
        <>
          <span className="whitespace-nowrap">{formatDay(istDate(row.admittedAt))}</span>
          <div className="text-small text-quiet">{daysLabel(row.days)}</div>
        </>
      ),
    },
  ];
}

const MONEY_COLUMNS: Column<AdmittedRow>[] = [
  {
    header: 'Total',
    isNumber: true,
    cell: ({ money }) => money && formatINR(money.totalPaise),
  },
  {
    header: 'Balance',
    isNumber: true,
    cell: ({ money }) =>
      money && (
        <>
          {formatINR(Math.abs(money.balancePaise))}
          {money.balancePaise < 0 && (
            <div className="text-small text-quiet">deposit left</div>
          )}
        </>
      ),
  },
];

const DISCHARGED_COLUMNS: Column<DischargedRow>[] = [
  { header: 'Patient', cell: (row) => <PatientCell row={row} isLink /> },
  {
    header: 'Discharged',
    cell: (row) => (
      <span className="whitespace-nowrap">{formatDay(istDate(row.dischargedAt))}</span>
    ),
  },
  {
    header: 'Final bill',
    cell: ({ bill }) => (
      <Link href={`/bills/${bill.id}`} className={`whitespace-nowrap ${linkClass}`}>
        {bill.billNo}
      </Link>
    ),
  },
  { header: 'Status', cell: ({ bill }) => <BillStatusBadge bill={bill} /> },
  { header: 'Total', isNumber: true, cell: ({ bill }) => formatINR(bill.totalPaise) },
];
