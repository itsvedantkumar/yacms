import type { Metadata } from 'next';
import Link from 'next/link';
import { can } from '@/auth/permissions';
import { requirePermission } from '@/auth/page-access';
import { linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDay, MODE_CHOICES } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { Panel } from '@/components/panel';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { type DayEnd, dayEnd } from '@/services/reports';
import { daysAgo } from '../days';
import { CsvLink, QuickDays } from '../report-links';
import { CashCount } from './cash-count';
import { PaymentList } from './payment-list';

export const metadata: Metadata = { title: 'Day-end collection' };

type Props = { searchParams: Promise<{ date?: string | string[] }> };

export default async function DayEndPage({ searchParams }: Props) {
  const actor = await requirePermission('report.own');
  const isOwner = can(actor, 'report.all');
  const date = dayParam((await searchParams).date);
  const report = await dayEnd(await getDb(), actor, { date });
  const addressOf = (day: string) => `/reports/day-end?date=${day}`;
  return (
    <>
      <PageHeader
        title={isOwner ? 'Day-end collection' : 'My collection'}
        subtitle={formatDay(date)}
      >
        <CsvLink href={`/reports/day-end/csv?date=${date}`} />
      </PageHeader>
      <QuickDays
        current={addressOf(date)}
        choices={[
          { href: addressOf(istDate()), label: 'Today' },
          { href: addressOf(daysAgo(1)), label: 'Yesterday' },
        ]}
      >
        <DateFilter action="/reports/day-end" date={date} />
      </QuickDays>
      <div className="grid gap-6">
        {report.staff.length === 0 ? (
          <EmptyState title="No money taken on this day">
            Payments show here as soon as they are saved.
          </EmptyState>
        ) : (
          <Collected key={date} totals={report.totals} isOwner={isOwner} />
        )}
        {isOwner && report.staff.length > 0 && <ByStaff report={report} />}
        <BillsMade departments={report.departments} />
        <Discounts discounts={report.discounts} />
        <Cancelled cancelled={report.cancelled} />
        {report.payments.length > 0 && <PaymentList report={report} isOwner={isOwner} />}
      </div>
    </>
  );
}

function Collected({ totals, isOwner }: Pick<DayEnd, 'totals'> & { isOwner: boolean }) {
  return (
    <Panel>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 tabular-nums md:grid-cols-5">
        <div className="max-md:col-span-2">
          <dt className="text-small text-quiet">Total collected</dt>
          <dd className="text-[28px]/9 font-[650]">{formatINR(totals.totalPaise)}</dd>
        </div>
        {MODE_CHOICES.map(({ value, label }) => (
          <div key={value}>
            <dt className="text-small text-quiet">{label}</dt>
            <dd className="text-[20px]/9 font-[650]">
              {formatINR(totals[`${value}Paise`])}
            </dd>
          </div>
        ))}
      </dl>
      {totals.refundedPaise > 0 && (
        <p className="mt-4 border-t border-line pt-3 text-small text-quiet">
          {formatINR(totals.refundedPaise)} given back as refunds is already taken off.
        </p>
      )}
      {totals.cashPaise >= 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="max-w-md">
            <CashCount cashPaise={totals.cashPaise} isOwn={!isOwner} />
          </div>
        </div>
      )}
    </Panel>
  );
}

function ByStaff({ report: { staff, totals } }: { report: DayEnd }) {
  return (
    <section>
      <h2 className="mb-3">By staff member</h2>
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
            // Most people use one or two modes; zeros would hide those.
            cell: (row: DayEnd['staff'][number]) =>
              row[`${value}Paise`] === 0 ? null : formatINR(row[`${value}Paise`]),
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
    </section>
  );
}

function BillsMade({ departments }: Pick<DayEnd, 'departments'>) {
  if (departments.length === 0) return null;
  const sum = (key: 'count' | 'discountPaise' | 'totalPaise') =>
    departments.reduce((total, row) => total + row[key], 0);
  return (
    <section>
      <h2 className="mb-1">Bills made</h2>
      <p className="mb-3 text-small text-quiet">
        Paid or not. Cancelled bills are left out.
      </p>
      <DataTable
        caption="Bills made on this day by department"
        rows={departments}
        rowKey={(row) => row.type}
        empty={null}
        columns={[
          {
            header: 'Department',
            cell: (row) => BILL_TYPE_LABELS[row.type],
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
    </section>
  );
}

function BillLink({ row }: { row: { billId: number; billNo: string } }) {
  return (
    <Link href={`/bills/${row.billId}`} className={linkClass}>
      {row.billNo}
    </Link>
  );
}

function Discounts({ discounts }: Pick<DayEnd, 'discounts'>) {
  if (discounts.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3">Discounts given</h2>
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
    </section>
  );
}

function Cancelled({ cancelled }: Pick<DayEnd, 'cancelled'>) {
  if (cancelled.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3">Bills cancelled on this day</h2>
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
            cell: (row) => formatINR(row.totalPaise),
          },
        ]}
      />
    </section>
  );
}
