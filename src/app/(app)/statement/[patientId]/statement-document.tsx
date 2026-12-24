import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Facts,
  PaperFooter,
  PaperSheet,
  patientFacts,
  SellerHeader,
} from '@/components/document';
import {
  BILL_TYPE_LABELS,
  formatDateTime,
  formatDay,
  MODE_LABELS,
} from '@/components/format';
import { billStatus } from '@/components/status-badge';
import { WholeNumbers } from '@/components/whole-numbers';
import { formatDays } from '@/app/(app)/reports/days';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { Statement } from '@/services/reports';

type Props = {
  view: Statement;
  days: { from: string; to: string };
  /** Who prints it. */
  by: string;
};

/** Every bill and payment of one patient on paper, with one total due. */
export function StatementDocument({ view, days, by }: Props) {
  const { patient, seller, admission, balancePaise, totalDuePaise } = view;
  // Beside a stay that is not billed yet, "Total due ₹0" reads as if nothing were to pay.
  const hasTotal = !admission || view.billedPaise > 0 || view.paidPaise > 0;
  const about = { patient, paper: 'Patient statement' };
  return (
    <PaperSheet about={about}>
      <SellerHeader seller={seller} title="Patient statement" />
      <Facts
        facts={[
          ...patientFacts(patient),
          patient.phone !== null && { label: 'Phone', value: patient.phone },
          { label: 'Period', value: formatDays(days) },
          { label: 'Printed on', value: formatDateTime(new Date()) },
        ]}
      />
      <Bills bills={view.bills} />
      <Payments payments={view.payments} />
      {/* On one sheet, so that no line of it stands alone on the next. */}
      <div className="break-inside-avoid">
        {hasTotal && <Totals view={view} />}
        {admission && <CurrentAdmission admission={admission} hasTotal={hasTotal} />}
        {totalDuePaise !== balancePaise && (
          <p className="mt-3 font-semibold">
            With the bills of other days, the{' '}
            {totalDuePaise < 0 ? 'refund due' : 'total due'} is{' '}
            {formatINR(Math.abs(totalDuePaise))}.
          </p>
        )}
        <PaperFooter by={`Prepared by ${by}`} seller={seller} about={about} />
      </div>
    </PaperSheet>
  );
}

const HEAD = 'py-1.5 text-paper-small font-semibold';
const NUMBER = 'pl-2 text-right whitespace-nowrap tabular-nums md:pl-3';
const ROW = 'break-inside-avoid border-b border-paper-line align-top';
const DETAIL = 'text-paper-small text-paper-quiet';
/** The padding makes it easier to tap and moves nothing. */
const RECORD = '-my-3 py-3 whitespace-nowrap underline underline-offset-2';
/** On a phone the amounts stand below the number: side by side there is no room for all. */
const BILL_ROW = 'phone:grid phone:grid-cols-3';
const BILL_CELL = 'phone:col-span-full phone:pb-0';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4">
      <h2 className="text-paper-strong font-bold">{title}</h2>
      {children}
    </section>
  );
}

type Bill = Statement['bills'][number];

function Bills({ bills }: Pick<Statement, 'bills'>) {
  return (
    <Section title="Bills">
      {bills.length === 0 ? (
        <p>No bills in this period.</p>
      ) : (
        // The roles are spelled out for the phone, as in `DataTable`.
        <table role="table" className="w-full border-collapse phone:block">
          <thead role="rowgroup" className="phone:block">
            <tr role="row" className={`border-b border-black text-left ${BILL_ROW}`}>
              <th role="columnheader" className={`${HEAD} ${BILL_CELL}`}>
                Bill
              </th>
              {['Total', 'Paid', 'Balance'].map((label) => (
                <th key={label} role="columnheader" className={`${HEAD} ${NUMBER}`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="phone:block">
            {bills.map((bill) => (
              <BillLine key={bill.id} bill={bill} />
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}

function BillLine({ bill }: { bill: Bill }) {
  const struck = bill.status === 'cancelled' ? 'text-paper-quiet line-through' : '';
  return (
    <tr role="row" className={`${ROW} ${BILL_ROW}`}>
      <td role="cell" className={`py-1.5 ${BILL_CELL}`}>
        <Link href={`/bills/${bill.id}`} className={`${RECORD} ${struck}`}>
          {bill.billNo}
        </Link>
        <div className={DETAIL}>
          {formatDay(istDate(bill.createdAt))}, {BILL_TYPE_LABELS[bill.type]}.{' '}
          {billNote(bill)}
        </div>
      </td>
      <td role="cell" className={`py-1.5 ${NUMBER} ${struck}`}>
        {formatINR(bill.totalPaise)}
      </td>
      <td role="cell" className={`py-1.5 ${NUMBER}`}>
        {formatINR(bill.paidPaise)}
      </td>
      <td role="cell" className={`py-1.5 ${NUMBER}`}>
        {formatINR(bill.balancePaise)}
      </td>
    </tr>
  );
}

function billNote(bill: Bill): string {
  const [, status] = billStatus(bill);
  if (bill.status === 'cancelled') return status;
  if (bill.settledInBillId !== null) return 'Included in the IPD final bill';
  if (bill.onIpdAccount) return `${status}, not yet billed`;
  return bill.linkedPaise > 0
    ? `${status}. Includes ${formatINR(bill.linkedPaise)} of pharmacy and lab bills`
    : status;
}

function Payments({ payments }: Pick<Statement, 'payments'>) {
  if (payments.length === 0) return null;
  return (
    <Section title="Payments and refunds">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-black text-left">
            <th className={HEAD}>Receipt</th>
            <th className={`${HEAD} ${NUMBER}`}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id} className={ROW}>
              <td className="py-1.5">
                <Link href={`/payments/${payment.id}/print`} className={RECORD}>
                  {payment.receiptNo}
                </Link>
                <div className={DETAIL}>
                  <WholeNumbers>{paymentNote(payment)}</WholeNumbers>
                </div>
              </td>
              <td className={`py-1.5 ${NUMBER}`}>{formatINR(payment.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function paymentNote({
  createdAt,
  kind,
  mode,
  billNo,
  ipNo,
}: Statement['payments'][number]): string {
  return [
    formatDay(istDate(createdAt)),
    `${kind === 'refund' ? 'Refund by ' : ''}${MODE_LABELS[mode]}`,
    billNo === null ? `deposit for ${ipNo}` : `for ${billNo}`,
  ].join(', ');
}

type Line = { label: string; paise: number };

/** The last line is the one that matters. */
function Sums({ lines, result }: { lines: Line[]; result: Line }) {
  return (
    <dl className="mt-1 grid gap-1">
      {lines.map(({ label, paise }) => (
        <div key={label} className="flex justify-between gap-4">
          <dt>{label}</dt>
          <dd className="tabular-nums">{formatINR(paise)}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t border-black pt-1.5 text-paper-strong font-bold">
        <dt>{result.label}</dt>
        <dd className="tabular-nums">{formatINR(result.paise)}</dd>
      </div>
    </dl>
  );
}

const dueLine = (paise: number, due: string, over: string): Line =>
  paise < 0 ? { label: over, paise: -paise } : { label: due, paise };

function Totals({ view }: { view: Statement }) {
  const { departments, billedPaise, paidPaise, balancePaise, admission } = view;
  return (
    <Section title={admission ? 'Total of finished bills' : 'Total'}>
      <Sums
        lines={[
          ...departments.map(({ type, totalPaise }) => ({
            label: BILL_TYPE_LABELS[type],
            paise: totalPaise,
          })),
          ...(departments.length > 1 ? [{ label: 'All bills', paise: billedPaise }] : []),
          { label: 'Paid', paise: -paidPaise },
        ]}
        result={
          admission
            ? dueLine(
                balancePaise,
                'Due on finished bills',
                'Refund due on finished bills'
              )
            : dueLine(balancePaise, 'Total due', 'Refund due')
        }
      />
    </Section>
  );
}

function CurrentAdmission({
  admission,
  hasTotal,
}: {
  admission: NonNullable<Statement['admission']>;
  /** The total of the finished bills stands above. */
  hasTotal: boolean;
}) {
  return (
    <div className="mt-4 border border-black px-3 pb-3 *:mt-2">
      <Section title={`Now admitted, ${admission.ipNo}`}>
        <p className={DETAIL}>
          Since {formatDateTime(admission.admittedAt)}. Not yet billed
          {hasTotal && ', so not in the total above'}.
        </p>
        <Sums
          lines={[
            { label: 'Charges so far', paise: admission.chargesPaise },
            { label: 'Pharmacy and lab on account', paise: admission.onAccountPaise },
            ...(admission.roundOffPaise === 0
              ? []
              : [{ label: 'Round off', paise: admission.roundOffPaise }]),
            { label: 'Deposits', paise: -admission.depositsPaise },
          ]}
          result={dueLine(admission.balancePaise, 'To pay so far', 'Deposit left')}
        />
      </Section>
    </div>
  );
}
