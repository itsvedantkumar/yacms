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
  const { patient, seller, balancePaise, totalDuePaise } = view;
  return (
    <PaperSheet>
      <SellerHeader seller={seller} title="Patient Statement" />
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
      <Totals view={view} />
      {view.admission && <CurrentAdmission admission={view.admission} />}
      {totalDuePaise !== balancePaise && (
        <p className="mt-3 font-semibold">
          With the bills of other days, the{' '}
          {totalDuePaise < 0 ? 'refund due' : 'total due'} is{' '}
          {formatINR(Math.abs(totalDuePaise))}.
        </p>
      )}
      <PaperFooter by={`Prepared by ${by}`} seller={seller} />
    </PaperSheet>
  );
}

const HEAD = 'py-1.5 text-paper-small font-semibold';
const NUMBER = 'pl-2 text-right whitespace-nowrap tabular-nums md:pl-3';
const ROW = 'break-inside-avoid border-b border-paper-line align-top';
const DETAIL = 'text-paper-small text-paper-quiet';
/** On a phone a number breaks at a slash rather than push the amounts off the paper. */
const RECORD_NO = 'wide:whitespace-nowrap';
/** The padding makes it easier to tap and moves nothing. */
const RECORD = `-my-3 py-3 underline underline-offset-2 ${RECORD_NO}`;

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
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-black text-left">
              <th className={HEAD}>Bill</th>
              <th className={`${HEAD} ${NUMBER}`}>Total</th>
              <th className={`${HEAD} ${NUMBER}`}>Paid</th>
              <th className={`${HEAD} ${NUMBER}`}>Balance</th>
            </tr>
          </thead>
          <tbody>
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
  const isCancelled = bill.status === 'cancelled';
  const isOwed = !isCancelled && !bill.onIpdAccount;
  const struck = isCancelled ? 'text-paper-quiet line-through' : '';
  return (
    <tr className={ROW}>
      <td className="py-1.5">
        <Link href={`/bills/${bill.id}`} className={`${RECORD} ${struck}`}>
          {bill.billNo}
        </Link>
        <div className={DETAIL}>
          {formatDay(istDate(bill.createdAt))}, {BILL_TYPE_LABELS[bill.type]}.{' '}
          {billNote(bill)}
        </div>
      </td>
      <td className={`py-1.5 ${NUMBER} ${struck}`}>{formatINR(bill.totalPaise)}</td>
      <td className={`py-1.5 ${NUMBER}`}>{isOwed && formatINR(bill.paidPaise)}</td>
      <td className={`py-1.5 ${NUMBER}`}>{isOwed && formatINR(bill.balancePaise)}</td>
    </tr>
  );
}

function billNote(bill: Bill): string {
  if (bill.status === 'cancelled') return 'Cancelled';
  if (bill.settledInBillId !== null) return 'Included in the IPD final bill';
  if (bill.onIpdAccount) return 'On IPD account, not yet billed';
  const status = paidStatus(bill);
  return bill.linkedPaise > 0
    ? `${status}. Includes ${formatINR(bill.linkedPaise)} of pharmacy and lab bills`
    : status;
}

function paidStatus({ balancePaise, paidPaise }: Bill): string {
  if (balancePaise < 0) return 'Refund due';
  if (balancePaise === 0) return 'Paid';
  return paidPaise > 0 ? 'Part paid' : 'Not paid';
}

function Payments({ payments }: Pick<Statement, 'payments'>) {
  if (payments.length === 0) return null;
  return (
    <Section title="Payments and refunds">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-black text-left">
            <th className={HEAD}>Receipt</th>
            <th className={HEAD}>For</th>
            <th className={`${HEAD} ${NUMBER}`}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id} className={ROW}>
              <td className="py-1.5 pr-3">
                <Link href={`/payments/${payment.id}/print`} className={RECORD}>
                  {payment.receiptNo}
                </Link>
                <div className={DETAIL}>
                  {formatDay(istDate(payment.createdAt))},{' '}
                  {payment.kind === 'refund' && 'Refund by '}
                  {MODE_LABELS[payment.mode]}
                </div>
              </td>
              <td className={`py-1.5 ${RECORD_NO}`}>
                {payment.billNo ?? payment.ipNo}
                {payment.billNo === null && <div className={DETAIL}>Deposit</div>}
              </td>
              <td className={`py-1.5 ${NUMBER}`}>{formatINR(payment.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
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
  const { departments, billedPaise, paidPaise, balancePaise } = view;
  return (
    <div className="break-inside-avoid">
      <Section title="Total">
        <Sums
          lines={[
            ...departments.map(({ type, totalPaise }) => ({
              label: BILL_TYPE_LABELS[type],
              paise: totalPaise,
            })),
            ...(departments.length > 1
              ? [{ label: 'All bills', paise: billedPaise }]
              : []),
            // Not `-paidPaise`, which prints nothing paid as "-₹0".
            { label: 'Paid', paise: 0 - paidPaise },
          ]}
          result={dueLine(balancePaise, 'Total due', 'Refund due')}
        />
      </Section>
    </div>
  );
}

function CurrentAdmission({
  admission,
}: {
  admission: NonNullable<Statement['admission']>;
}) {
  return (
    <div className="mt-4 break-inside-avoid border border-black px-3 pb-3 *:mt-2">
      <Section title={`Now admitted, ${admission.ipNo}`}>
        <p className={DETAIL}>
          Since {formatDateTime(admission.admittedAt)}. Not yet billed, so not in the
          total above.
        </p>
        <Sums
          lines={[
            { label: 'Charges so far', paise: admission.chargesPaise },
            { label: 'Pharmacy and lab on account', paise: admission.onAccountPaise },
            { label: 'Deposits', paise: 0 - admission.depositsPaise },
          ]}
          result={dueLine(admission.balancePaise, 'To pay so far', 'Deposit left')}
        />
      </Section>
    </div>
  );
}
