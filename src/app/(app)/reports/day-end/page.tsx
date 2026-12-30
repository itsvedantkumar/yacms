import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { can } from '@/auth/permissions';
import { requirePermission } from '@/auth/page-access';
import { PersonCell } from '@/components/avatar';
import { linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDay, MODE_CHOICES } from '@/components/format';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { PrintButton } from '@/components/print-button';
import { PrintHead } from '@/components/print-page';
import { Split } from '@/components/split';
import { StatCards } from '@/components/stat';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { getClinicName } from '@/services/clinic-name';
import { type DayEnd, dayEnd } from '@/services/reports';
import { daysAgo } from '../days';
import { backToReports, CsvLink, QuickDays } from '../report-links';
import { CashCount } from './cash-count';
import { PaymentList } from './payment-list';

export const metadata: Metadata = { title: 'Day-end collection' };

type Props = { searchParams: Promise<{ date?: string | string[] }> };

export default async function DayEndPage({ searchParams }: Props) {
  const actor = await requirePermission('report.own');
  const isOwner = can(actor, 'report.all');
  const date = dayParam((await searchParams).date);
  const db = await getDb();
  const report = await dayEnd(db, actor, { date });
  const { totals } = report;
  const hasPayments = report.payments.length > 0;
  const hasCash = hasPayments && totals.cashPaise >= 0;
  const hasTables =
    (isOwner && hasPayments) ||
    [report.departments, report.discounts, report.cancelled].some(
      (rows) => rows.length > 0
    );
  const cashCheck = hasCash && (
    // Counting the drawer is what most open this for.
    <div data-first>
      <Panel title="Cash check">
        <CashCount key={date} cashPaise={totals.cashPaise} isOwn={!isOwner} />
      </Panel>
    </div>
  );
  const tables = (
    <>
      {isOwner && hasPayments && <ByStaff report={report} />}
      <BillsMade report={report} />
      <Discounts discounts={report.discounts} />
      <Cancelled cancelled={report.cancelled} />
    </>
  );
  const addressOf = (day: string) => `/reports/day-end?date=${day}`;
  return (
    <Page
      title={isOwner ? 'Day-end collection' : 'My collection'}
      subtitle={formatDay(date)}
      back={isOwner ? backToReports : undefined}
      filters={
        <QuickDays
          current={addressOf(date)}
          choices={[
            { href: addressOf(istDate()), label: 'Today' },
            { href: addressOf(daysAgo(1)), label: 'Yesterday' },
          ]}
        >
          <DateFilter action="/reports/day-end" date={date} />
        </QuickDays>
      }
      actions={
        <>
          <PrintButton />
          <CsvLink href={`/reports/day-end/csv?date=${date}`} />
        </>
      }
    >
      <PrintHead
        name={await getClinicName(db)}
        details={[!isOwner && `Taken by ${actor.name}`]}
      />
      {hasPayments ? (
        <div className="print:mb-5">
          <Collected totals={totals} />
        </div>
      ) : (
        <EmptyState title="No money taken on this day">
          Payments show here as soon as they are saved.
        </EmptyState>
      )}
      {hasCash && hasTables ? (
        <Split mode="aside" pane={cashCheck}>
          {tables}
        </Split>
      ) : (
        <>
          {cashCheck}
          {tables}
        </>
      )}
      {hasPayments && <PaymentList report={report} isOwner={isOwner} />}
    </Page>
  );
}

function Collected({ totals }: Pick<DayEnd, 'totals'>) {
  return (
    <StatCards
      label="Money collected"
      stats={[
        {
          label: 'Total collected',
          icon: 'money',
          look: 'filled',
          value: formatINR(totals.totalPaise),
          note:
            totals.refundedPaise > 0 &&
            `${formatINR(totals.refundedPaise)} given back as refunds is already taken off`,
        },
        ...MODE_CHOICES.map(({ value, label }) => ({
          label,
          icon: value,
          value: formatINR(totals[`${value}Paise`]),
        })),
      ]}
    />
  );
}

/** A heading and its table, which go to the next sheet of paper together. */
function Part({ children }: { children: ReactNode }) {
  return <div className="min-w-0 break-inside-avoid">{children}</div>;
}

function ByStaff({ report: { staff, totals } }: { report: DayEnd }) {
  return (
    <Part>
      <DataTable
        title="By staff member"
        caption="Money taken by each staff member"
        rows={staff}
        rowKey={(row) => row.userId}
        empty={null}
        columns={[
          {
            header: 'Staff',
            cell: (row) => <PersonCell id={row.userId} name={row.name} />,
            total: 'Total',
          },
          ...MODE_CHOICES.map(({ value, label }) => ({
            header: label,
            isNumber: true,
            cell: (row: DayEnd['staff'][number]) => formatINR(row[`${value}Paise`]),
            total: formatINR(totals[`${value}Paise`]),
          })),
          {
            header: 'Total',
            isNumber: true,
            cell: (row) => (
              <span className="font-semibold">{formatINR(row.totalPaise)}</span>
            ),
            total: formatINR(totals.totalPaise),
          },
        ]}
      />
    </Part>
  );
}

function BillsMade({ report: { departments, linkedPaise } }: { report: DayEnd }) {
  if (departments.length === 0) return null;
  const sum = (key: 'count' | 'discountPaise' | 'totalPaise') =>
    departments.reduce((total, row) => total + row[key], 0);
  return (
    <Part>
      <DataTable
        title="Bills made"
        note="Paid or not. Cancelled bills are left out."
        caption="Bills made on this day by department"
        rows={departments}
        rowKey={(row) => row.type}
        empty={null}
        columns={[
          {
            header: 'Department',
            cell: (row) => (
              <>
                {BILL_TYPE_LABELS[row.type]}
                {row.type === 'ipd' && linkedPaise > 0 && (
                  <div className="text-small font-normal text-quiet">
                    Without {formatINR(linkedPaise)} of pharmacy and lab bills, which
                    count on the day they were made
                  </div>
                )}
              </>
            ),
            total: 'Total',
          },
          {
            header: 'Bills',
            isNumber: true,
            cell: (row) => row.count,
            total: sum('count'),
          },
          {
            header: 'Discount',
            isNumber: true,
            cell: (row) => formatINR(row.discountPaise),
            total: formatINR(sum('discountPaise')),
          },
          {
            header: 'Value',
            isNumber: true,
            cell: (row) => formatINR(row.totalPaise),
            total: formatINR(sum('totalPaise')),
          },
        ]}
      />
    </Part>
  );
}

function BillLink({ row }: { row: { billId: number; billNo: string } }) {
  return (
    <Link href={`/bills/${row.billId}`} className={`${linkClass} whitespace-nowrap`}>
      {row.billNo}
    </Link>
  );
}

function Discounts({ discounts }: Pick<DayEnd, 'discounts'>) {
  if (discounts.length === 0) return null;
  return (
    <Part>
      <DataTable
        title="Discounts given"
        caption="Bills with a discount"
        rows={discounts}
        rowKey={(row) => row.billId}
        empty={null}
        columns={[
          { header: 'Bill', cell: (row) => <BillLink row={row} /> },
          { header: 'Given by', cell: (row) => row.byName },
          { header: 'Reason', cell: (row) => row.reason },
          {
            header: 'Discount',
            isNumber: true,
            cell: (row) => formatINR(row.discountPaise),
          },
        ]}
      />
    </Part>
  );
}

function Cancelled({ cancelled }: Pick<DayEnd, 'cancelled'>) {
  if (cancelled.length === 0) return null;
  return (
    <Part>
      <DataTable
        title="Bills cancelled on this day"
        caption="Bills cancelled on this day"
        rows={cancelled}
        rowKey={(row) => row.billId}
        empty={null}
        columns={[
          { header: 'Bill', cell: (row) => <BillLink row={row} /> },
          { header: 'Cancelled by', cell: (row) => row.byName },
          { header: 'Reason', cell: (row) => row.reason },
          {
            header: 'Bill total',
            isNumber: true,
            className: 'whitespace-nowrap',
            cell: (row) => formatINR(row.totalPaise),
          },
        ]}
      />
    </Part>
  );
}
