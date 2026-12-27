import { amountInWords, formatINR } from '@/domain/money';
import type { BillView } from '@/services/bills/views';
import {
  Facts,
  PaperDay,
  PaperFooter,
  PaperSheet,
  patientFacts,
  SellerHeader,
} from './document';
import { formatDateTime, formatDay, MODE_LABELS } from './format';
import { WholeNumbers } from './whole-numbers';

/** The printed bill. Shown to staff, and to the patient through a shared link. */
export function BillDocument({ view }: { view: BillView }) {
  const { bill, items, patient, doctor, seller, stay, followUp } = view;
  const isCancelled = bill.status === 'cancelled';
  const about = { patient, paper: `Bill ${bill.billNo}` };
  return (
    <PaperSheet size={bill.type === 'ipd' ? 'quarter' : undefined} about={about}>
      {/* Only a mark, drawn by the style sheet; the words are at the end of the bill. */}
      {isCancelled && <div className="watermark" />}
      <SellerHeader seller={seller} title={bill.docTitle} />
      <Facts
        facts={[
          { label: 'Bill no.', value: bill.billNo },
          { label: 'Date', value: formatDateTime(bill.createdAt) },
          ...patientFacts(patient),
          doctorFact(view),
          view.tokenNo !== null && { label: 'Token no.', value: view.tokenNo },
          view.ipNo !== null && { label: 'Admission no.', value: view.ipNo },
          stay !== null && {
            label: 'Admitted on',
            value: formatDateTime(stay.admittedAt),
          },
          stay !== null &&
            stay.dischargedAt !== null && {
              label: 'Discharged on',
              value: formatDateTime(stay.dischargedAt),
            },
        ]}
      />
      <ItemTable items={items} isPharmacy={bill.type === 'pharmacy'} />
      {/* On one sheet, so that no line of it stands alone on the next. */}
      <div className="break-inside-avoid">
        <Totals bill={bill} />
        {bill.taxed && bill.taxPaise > 0 && <TaxSummary items={items} />}
        <p className="mt-3">
          Amount in words:{' '}
          <span className="font-semibold">{amountInWords(bill.totalPaise)}</span>
        </p>
        <PaymentList view={view} />
        {followUp && !isCancelled && (
          <p className="mt-3">
            Follow-up visit until {formatDay(followUp.lastDay)}:{' '}
            <span className="font-semibold">
              {followUp.feePaise === 0 ? 'free' : formatINR(followUp.feePaise)}
            </span>
          </p>
        )}
        {isCancelled && (
          <p className="mt-3 border border-black p-2 font-semibold">
            This bill was cancelled on {formatDateTime(bill.cancelledAt!)}.
          </p>
        )}
        <PaperFooter
          by={`Billed by ${view.createdByName}`}
          seller={seller}
          about={about}
        />
        {doctor?.registrationNo && bill.type === 'opd' && (
          <p className="mt-1 text-paper-small">
            {doctor.name}, reg. no. {doctor.registrationNo}
          </p>
        )}
      </div>
    </PaperSheet>
  );
}

const DOCTOR_LABELS = {
  opd: 'Doctor',
  ipd: 'Doctor',
  pharmacy: 'Prescribed by',
  lab: 'Referred by',
};

/** The doctor of the visit or stay, or whoever prescribed or referred. */
export function doctorFact({ bill, doctor }: Pick<BillView, 'bill' | 'doctor'>) {
  const name = doctor
    ? [doctor.name, doctor.qualification].filter(Boolean).join(', ')
    : bill.prescriberName;
  return name ? { label: DOCTOR_LABELS[bill.type], value: name } : null;
}

const HEAD = 'py-1.5 text-paper-small font-semibold';
const NUMBER = 'pl-3 text-right whitespace-nowrap tabular-nums';

function ItemTable({
  items,
  isPharmacy,
}: {
  items: BillView['items'];
  isPharmacy: boolean;
}) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="border-y border-black text-left">
          <th className={HEAD}>{isPharmacy ? 'Medicine' : 'Service'}</th>
          <th className={`${HEAD} ${NUMBER}`}>Qty</th>
          <th className={`${HEAD} ${NUMBER}`}>Rate</th>
          <th className={`${HEAD} ${NUMBER}`}>Amount</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr
            key={item.id}
            className="break-inside-avoid border-b border-paper-line align-top"
          >
            <td className="py-1.5 wrap-anywhere">
              <WholeNumbers>{item.description}</WholeNumbers>
              {item.date && <PaperDay>{formatDay(item.date)}</PaperDay>}
              <div className="text-paper-small text-paper-quiet">
                {itemDetail({ ...item, date: null })}
              </div>
            </td>
            <td className={`py-1.5 ${NUMBER}`}>{item.qty}</td>
            <td className={`py-1.5 ${NUMBER}`}>{formatINR(item.unitPricePaise)}</td>
            <td className={`py-1.5 ${NUMBER}`}>{formatINR(item.grossPaise)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Day, batch, expiry, maker, tax code and rate, as far as the line has them. */
export function itemDetail(item: BillView['items'][number]): string {
  return [
    item.date && formatDay(item.date),
    item.batchNo && `Batch ${item.batchNo}`,
    // Printed on the pack as month and year.
    item.expiry && `Exp ${item.expiry.slice(5, 7)}/${item.expiry.slice(0, 4)}`,
    item.manufacturer,
    item.hsnSac && `${item.kind === 'medicine' ? 'HSN' : 'SAC'} ${item.hsnSac}`,
    item.gstRateBp > 0 && `GST ${item.gstRateBp / 100}%`,
  ]
    .filter(Boolean)
    .join(', ');
}

function Totals({ bill }: Pick<BillView, 'bill'>) {
  const lines = [
    { label: 'Subtotal', paise: bill.subtotalPaise },
    { label: 'Discount', paise: -bill.discountPaise },
    { label: 'Round off', paise: bill.roundOffPaise },
  ];
  const isPlain = bill.discountPaise === 0 && bill.roundOffPaise === 0;
  return (
    <dl className="mt-3 grid gap-1">
      {!isPlain &&
        lines.map(
          ({ label, paise }) =>
            paise !== 0 && <Sum key={label} label={label} paise={paise} />
        )}
      <Sum label="Total" paise={bill.totalPaise} isStrong />
    </dl>
  );
}

function Sum({
  label,
  paise,
  isStrong = false,
}: {
  label: string;
  paise: number;
  isStrong?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-4 ${isStrong ? 'text-paper-strong font-bold not-first:border-t not-first:border-black not-first:pt-1' : ''}`}
    >
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatINR(paise)}</dd>
    </div>
  );
}

type TaxRow = { rateBp: number; taxable: number; cgst: number; sgst: number };

function TaxSummary({ items }: Pick<BillView, 'items'>) {
  const rows = new Map<number, TaxRow>();
  for (const { gstRateBp: rateBp, taxablePaise, taxPaise } of items) {
    const row = rows.get(rateBp) ?? { rateBp, taxable: 0, cgst: 0, sgst: 0 };
    const cgst = Math.floor(taxPaise / 2);
    row.taxable += taxablePaise;
    row.cgst += cgst;
    row.sgst += taxPaise - cgst;
    rows.set(rateBp, row);
  }
  const sorted = [...rows.values()].sort((a, b) => a.rateBp - b.rateBp);
  return (
    <table className="mt-4 w-full border-collapse text-paper-small">
      <caption className="pb-1 text-left font-semibold">
        GST included in the amounts above
      </caption>
      <thead>
        <tr className="border-y border-paper-line text-left">
          <th className="py-1 font-semibold">Rate</th>
          <th className={`py-1 font-semibold ${NUMBER}`}>Taxable value</th>
          <th className={`py-1 font-semibold ${NUMBER}`}>CGST</th>
          <th className={`py-1 font-semibold ${NUMBER}`}>SGST</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map(({ rateBp, taxable, cgst, sgst }) => (
          <tr key={rateBp} className="border-b border-paper-line">
            <td className="py-1">{rateBp / 100}%</td>
            <td className={`py-1 ${NUMBER}`}>{formatINR(taxable)}</td>
            <td className={`py-1 ${NUMBER}`}>{formatINR(cgst)}</td>
            <td className={`py-1 ${NUMBER}`}>{formatINR(sgst)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PaymentList({ view: { bill, payments, ipNo } }: { view: BillView }) {
  if (bill.onIpdAccount && bill.status !== 'cancelled') {
    return (
      <p className="mt-3 border-t border-black pt-3 font-semibold">
        On IPD account <WholeNumbers>{ipNo!}</WholeNumbers>. To be paid with the final
        bill at discharge.
      </p>
    );
  }
  const { balancePaise } = bill;
  return (
    <div className="mt-3 border-t border-black pt-3">
      {payments.map((payment) => {
        const isRefund = payment.kind === 'refund';
        return (
          <div key={payment.id} className="flex break-inside-avoid justify-between gap-4">
            <span className="min-w-0 wrap-anywhere">
              {isRefund ? 'Refund' : 'Paid'} by {MODE_LABELS[payment.mode]},{' '}
              {formatDateTime(payment.createdAt)},{' '}
              <WholeNumbers>{payment.receiptNo}</WholeNumbers>
              {payment.reference && `, ref. ${payment.reference}`}
            </span>
            <span className="tabular-nums">
              {formatINR(isRefund ? -payment.amountPaise : payment.amountPaise)}
            </span>
          </div>
        );
      })}
      {bill.status !== 'cancelled' && (
        <p className="mt-1 flex break-before-avoid justify-between gap-4 text-paper-strong font-bold">
          <span>{balancePaise < 0 ? 'Refund due' : 'Balance due'}</span>
          <span className="tabular-nums">{formatINR(Math.abs(balancePaise))}</span>
        </p>
      )}
    </div>
  );
}
