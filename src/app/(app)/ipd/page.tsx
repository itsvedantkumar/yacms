import type { Metadata } from 'next';
import Link from 'next/link';
import { can } from '@/auth/permissions';
import { requirePermission } from '@/auth/page-access';
import { PersonCell } from '@/components/avatar';
import { LinkButton, linkClass } from '@/components/button';
import { type Column, DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ageAndSex, formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import {
  type AdmittedRow,
  type DischargedRow,
  listAdmitted,
  listDischarged,
} from '@/services/admissions';
import { summaryStates } from '@/services/summaries';
import { SummaryBadge } from './summary-badge';

export const metadata: Metadata = { title: 'IPD' };

const RECENT = 20;

export default async function AdmittedPage() {
  const actor = await requirePermission('admission.list');
  const db = await getDb();
  const admitted = await listAdmitted(db, actor);
  // Pharmacy and lab only need to know who is here.
  const isDesk = can(actor, 'admission.manage');
  const discharged = isDesk ? await listDischarged(db, actor, { limit: RECENT }) : [];
  const stays = [...admitted, ...discharged].map(({ id }) => id);
  const states: SummaryStates = isDesk
    ? await summaryStates(db, actor, stays)
    : new Map();
  return (
    <Page
      title="IPD"
      actions={
        isDesk && (
          <LinkButton href="/ipd/new" icon="add" variant="primary">
            Admit patient
          </LinkButton>
        )
      }
    >
      <DataTable
        caption="Admitted patients"
        title="Admitted now"
        note={
          admitted.length > 0 &&
          (admitted.length === 1 ? '1 patient' : `${admitted.length} patients`)
        }
        rows={admitted}
        rowKey={(row) => row.id}
        rowHref={isDesk ? (row) => `/ipd/${row.id}` : undefined}
        columns={[
          ...STAY_COLUMNS,
          // An empty column looks like a mistake, so it is there only for a value.
          ...[summaryColumn(states), ...MONEY_COLUMNS].filter(({ cell }) =>
            admitted.some((row) => cell(row))
          ),
        ]}
        empty={
          <EmptyState title="Nobody is admitted now">
            {isDesk && 'Use “Admit patient” when someone comes in.'}
          </EmptyState>
        }
      />
      {discharged.length > 0 && (
        <DataTable
          caption="Recently discharged"
          title="Recently discharged"
          rows={discharged}
          rowKey={(row) => row.id}
          rowHref={(row) => `/ipd/${row.id}`}
          columns={dischargedColumns(states)}
          empty={null}
        />
      )}
    </Page>
  );
}

const PATIENT_COLUMN: Column<Pick<AdmittedRow, 'patient'>> = {
  header: 'Patient',
  cell: ({ patient }) => (
    <div className="wide:min-w-52">
      <PersonCell
        id={patient.id}
        name={patient.name}
        below={
          <>
            {patient.uhid}, <span className="inline-block">{ageAndSex(patient)}</span>
          </>
        }
      />
    </div>
  ),
};

/** A few quiet words: in the same line on a phone, whose rows are long already. */
const BESIDE_OR_BELOW = 'text-small text-quiet wide:block';

const STAY_COLUMNS: Column<AdmittedRow>[] = [
  PATIENT_COLUMN,
  // Wide enough for the header and a usual name in one line, also beside a very long
  // name of a patient.
  {
    header: 'Room or bed',
    cell: (row) => row.room && <div className="wide:min-w-20">{row.room}</div>,
  },
  {
    header: 'Doctor',
    cell: (row) => <div className="wide:min-w-28">{row.doctorName}</div>,
  },
  {
    header: 'Admitted',
    cell: (row) => (
      <span className="whitespace-nowrap">
        {formatDay(istDate(row.admittedAt))}{' '}
        <span className={BESIDE_OR_BELOW}>
          {row.days === 1 ? '1 day' : `${row.days} days`}
        </span>
      </span>
    ),
  },
];

/** A tablet has no room for it, and the opened stay shows it too. */
const NOT_ON_TABLET = 'md:max-xl:hidden';

const MONEY_COLUMNS: Column<AdmittedRow>[] = [
  {
    header: 'Total',
    isNumber: true,
    className: NOT_ON_TABLET,
    cell: ({ money }) => money && formatINR(money.totalPaise),
  },
  // Money for the clinic and money of the patient: only one of them has an amount.
  {
    header: 'To pay',
    isNumber: true,
    cell: ({ money }) =>
      money &&
      money.balancePaise >= 0 &&
      (money.balancePaise === 0 ? (
        formatINR(0)
      ) : (
        <StatusBadge tone="warn">{formatINR(money.balancePaise)}</StatusBadge>
      )),
  },
  {
    header: 'Deposit left',
    isNumber: true,
    className: 'whitespace-nowrap',
    cell: ({ money }) =>
      money && money.balancePaise < 0 && formatINR(-money.balancePaise),
  },
];

type SummaryStates = Awaited<ReturnType<typeof summaryStates>>;

/** `isDue`: once the patient has gone home, a summary that is not there is missing. */
const summaryColumn = (states: SummaryStates, isDue = false): Column<{ id: number }> => ({
  header: 'Summary',
  className: isDue ? undefined : NOT_ON_TABLET,
  cell: ({ id }) => {
    const state = states.get(id);
    return state && (isDue || state !== 'none') && <SummaryBadge state={state} />;
  },
});

const dischargedColumns = (states: SummaryStates): Column<DischargedRow>[] => [
  PATIENT_COLUMN,
  {
    header: 'Discharged',
    cell: (row) => (
      <span className="whitespace-nowrap">{formatDay(istDate(row.dischargedAt))}</span>
    ),
  },
  summaryColumn(states, true),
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
