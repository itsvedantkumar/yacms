import type { ReactNode } from 'react';
import {
  Facts,
  PaperDay,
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
import { WholeNumbers } from '@/components/whole-numbers';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { AdmissionView } from '@/services/admissions';

/** Where the money of a stay stands today. It has no number and is not a bill. */
export function InterimBill({
  view,
  printedBy,
}: {
  view: AdmissionView;
  printedBy: string;
}) {
  const { admission, patient, seller, running, depositsPaise, balancePaise } = view;
  const charges = view.charges.filter((charge) => charge.removedAt === null);
  const about = { patient, paper: `Interim bill, ${admission.ipNo}` };
  return (
    <PaperSheet size="quarter" about={about}>
      <SellerHeader seller={seller} title="Interim bill" />
      <Facts
        facts={[
          { label: 'Admission no.', value: admission.ipNo },
          { label: 'Printed on', value: formatDateTime(new Date()) },
          ...patientFacts(patient),
          { label: 'Doctor', value: view.doctorName },
          admission.room !== null && { label: 'Room or bed', value: admission.room },
          { label: 'Admitted on', value: formatDateTime(admission.admittedAt) },
          { label: 'Days admitted', value: admission.days },
        ]}
      />
      {charges.length + view.accountBills.length === 0 ? (
        <p className="border-y border-black py-1.5">No charges yet.</p>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-black text-left text-paper-small">
              <th className="py-1.5 font-semibold">Service</th>
              <th className={`font-semibold ${NUMBER}`}>Qty</th>
              <th className={`font-semibold ${NUMBER}`}>Rate</th>
              <th className={`font-semibold ${NUMBER}`}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {charges.map((charge) => (
              <Item
                key={charge.id}
                name={charge.description}
                date={formatDay(charge.chargedOn)}
                qty={charge.qty}
                ratePaise={charge.unitPricePaise}
                paise={charge.amountPaise}
              />
            ))}
            {view.accountBills.map((bill) => (
              <Item
                key={bill.billNo}
                name={`${BILL_TYPE_LABELS[bill.type]} bill ${bill.billNo}`}
                date={formatDay(istDate(bill.createdAt))}
                qty={1}
                ratePaise={bill.totalPaise}
                paise={bill.totalPaise}
              />
            ))}
          </tbody>
        </table>
      )}
      {/* On one sheet, so that no line of it stands alone on the next. */}
      <div className="break-inside-avoid">
        <div className="mt-3 grid gap-1">
          {running.roundOffPaise !== 0 && (
            <Line paise={running.roundOffPaise}>Round off</Line>
          )}
          <Line paise={running.totalPaise} className="text-paper-strong font-bold">
            Total so far
          </Line>
        </div>
        <div className="mt-3 border-t border-black pt-3">
          {view.payments.map(({ id, kind, mode, createdAt, receiptNo, amountPaise }) => (
            <Line key={id} paise={kind === 'refund' ? -amountPaise : amountPaise}>
              {kind === 'refund' ? 'Refund' : 'Deposit'} by {MODE_LABELS[mode]},{' '}
              {formatDateTime(createdAt)}, <WholeNumbers>{receiptNo}</WholeNumbers>
            </Line>
          ))}
          {depositsPaise > 0 && (
            <Line paise={depositsPaise} className="mt-1 break-before-avoid font-semibold">
              Total deposits
            </Line>
          )}
          <Line
            paise={Math.abs(balancePaise)}
            className="mt-1 break-before-avoid text-paper-strong font-bold"
          >
            {balancePaise < 0 ? 'Deposit left' : 'To pay so far'}
          </Line>
        </div>
        <p className="mt-3 break-before-avoid">
          This is not the final bill. More charges may be added.
        </p>
        <PaperFooter by={`Printed by ${printedBy}`} seller={seller} about={about} />
      </div>
    </PaperSheet>
  );
}

const NUMBER = 'py-1.5 pl-3 text-right whitespace-nowrap tabular-nums';

function Item(props: {
  name: string;
  date: string;
  qty: number;
  ratePaise: number;
  paise: number;
}) {
  return (
    <tr className="break-inside-avoid border-b border-paper-line align-top">
      <td className="py-1.5 wrap-anywhere">
        <WholeNumbers>{props.name}</WholeNumbers>
        <PaperDay>{props.date}</PaperDay>
      </td>
      <td className={NUMBER}>{props.qty}</td>
      <td className={NUMBER}>{formatINR(props.ratePaise)}</td>
      <td className={NUMBER}>{formatINR(props.paise)}</td>
    </tr>
  );
}

function Line({
  paise,
  className = '',
  children,
}: {
  paise: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p className={`flex break-inside-avoid justify-between gap-4 ${className}`}>
      <span className="min-w-0 wrap-anywhere">{children}</span>
      <span className="tabular-nums">{formatINR(paise)}</span>
    </p>
  );
}
