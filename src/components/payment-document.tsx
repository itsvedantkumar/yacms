import { amountInWords, formatINR } from '@/domain/money';
import type { PaymentView } from '@/services/bills';
import { Facts, PaperFooter, PaperSheet, patientFacts, SellerHeader } from './document';
import { formatDateTime, MODE_LABELS } from './format';

/** The slip for one payment, deposit or refund. */
export function PaymentDocument({ view }: { view: PaymentView }) {
  const { payment, patient, seller, billType, billNo, ipNo } = view;
  const isRefund = payment.kind === 'refund';
  const isForStay = payment.admissionId !== null || billType === 'ipd';
  return (
    <PaperSheet size={isForStay ? 'quarter' : undefined}>
      <SellerHeader seller={seller} title={isRefund ? 'Refund voucher' : 'Receipt'} />
      <Facts
        facts={[
          { label: isRefund ? 'Voucher no.' : 'Receipt no.', value: payment.receiptNo },
          { label: 'Date', value: formatDateTime(payment.createdAt) },
          ...patientFacts(patient),
          billNo !== null && { label: 'For bill', value: billNo },
          ipNo !== null && {
            label: billNo === null ? 'Deposit for admission' : 'Admission no.',
            value: ipNo,
          },
          {
            label: isRefund ? 'Refunded by' : 'Paid by',
            value: MODE_LABELS[payment.mode],
          },
          payment.reference !== null && {
            label: 'Reference number',
            value: payment.reference,
          },
          payment.reason !== null && { label: 'Reason', value: payment.reason },
        ]}
      />
      <p className="flex justify-between gap-4 border-t border-black pt-4 text-paper-title font-bold">
        <span>{isRefund ? 'Amount given back' : 'Amount received'}</span>
        <span className="tabular-nums">{formatINR(payment.amountPaise)}</span>
      </p>
      <p className="mt-1">
        Amount in words:{' '}
        <span className="font-semibold">{amountInWords(payment.amountPaise)}</span>
      </p>
      <PaperFooter
        by={`${isRefund ? 'Given' : 'Received'} by ${payment.receivedByName}`}
        seller={seller}
      />
    </PaperSheet>
  );
}
