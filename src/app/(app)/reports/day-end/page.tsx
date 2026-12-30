import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { can } from '@/auth/permissions';
import { requirePermission } from '@/auth/page-access';
import { linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDay, MODE_CHOICES } from '@/components/format';
import { Page } from '@/components/page';
import { PrintButton } from '@/components/print-button';
import { PrintHead } from '@/components/print-page';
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

/** One number of the row at the top, which on a phone is three rows. */
const NUMBER =
  'min-w-0 px-gutter py-3 phone:not-first:border-t phone:not-first:border-line wide:flex-auto wide:py-4 md:not-last:border-r md:not-last:border-line print:not-last:border-r-0';

type Props = { searchParams: Promise<{ date?: string | string[] }> };

export default async function DayEndPage({ searchParams }: Props) {
  const actor = await requirePermission('report.own');
  const isOwner = can(actor, 'report.all');
  const date = dayParam((await searchParams).date);
  const db = await getDb();
  const report = await dayEnd(db, actor, { date });
  const hasPayments = report.payments.length > 0;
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
      flush
    >
      <PrintHead
        name={await getClinicName(db)}
        details={[!isOwner && `Taken by ${actor.name}`]}
      />
      {hasPayments && <Collected key={date} totals={report.totals} isOwner={isOwner} />}
      <div className="page-blocks print:mt-5">
        {!hasPayments && (
          <EmptyState title="No money taken on this day">
            Payments show here as soon as they are saved.
          </EmptyState>
        )}
        {isOwner && hasPayments && <ByStaff report={report} />}
        <BillsMade report={report} />
        <Discounts discounts={report.discounts} />
        <Cancelled cancelled={report.cancelled} />
        {hasPayments && <PaymentList report={report} isOwner={isOwner} />}
      </div>
    </Page>
  );
}

function Collected({ totals, isOwner }: Pick<DayEnd, 'totals'> & { isOwner: boolean }) {
  return (
    <>
      <dl className="grid grid-cols-2 border-b border-line tabular-nums wide:flex">
        <div className={`${NUMBER} col-span-2`}>
          <dt className="text-quiet">Total collected</dt>
          <dd className="text-number font-semibold">{formatINR(totals.totalPaise)}</dd>
        </div>
        {MODE_CHOICES.map(({ value, label }) => (
          <div key={value} className={NUMBER}>
            <dt className="text-quiet">{label}</dt>
            <dd className="text-title leading-8 font-semibold">
              {formatINR(totals[`${value}Paise`])}
            </dd>
          </div>
        ))}
      </dl>
      {(totals.cashPaise >= 0 || totals.refundedPaise > 0) && (
        <div className="space-y-3 border-b border-line px-gutter py-4">
          {totals.cashPaise >= 0 && (
            <div className="max-w-lg">
              <CashCount cashPaise={totals.cashPaise} isOwn={!isOwner} />
            </div>
          )}
          {totals.refundedPaise > 0 && (
            <p className="text-small text-quiet">
              {formatINR(totals.refundedPaise)} given back as refunds is already taken
              off.
            </p>
          )}
        </div>
      )}
    </>
  );
}

/** A heading and its table, which go to the next sheet of paper together. */
function Part({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="break-inside-avoid">
      <div className="mb-3">
        <h2>{title}</h2>
        {note && <p className="text-small text-quiet">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function ByStaff({ report: { staff, totals } }: { report: DayEnd }) {
  return (
    <Part title="By staff member">
      <DataTable
        caption="Money taken by each staff member"
        rows={staff}
        rowKey={(row) => row.userId}
        empty={null}
        columns={[
          { header: 'Staff', cell: (row) => row.name, total: 'Total' },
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
    <Part title="Bills made" note="Paid or not. Cancelled bills are left out.">
      <DataTable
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
    <Part title="Discounts given">
      <DataTable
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
    <Part title="Bills cancelled on this day">
      <DataTable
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
