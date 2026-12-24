import type { Metadata } from 'next';
import { idParam, orNotFound } from '@/auth/page-access';
import { requireUser } from '@/auth/session';
import { PaymentDocument } from '@/components/payment-document';
import { PrintPage } from '@/components/print-page';
import { getDb } from '@/db/client';
import { getPayment } from '@/services/bills';

export const metadata: Metadata = { title: 'Print receipt' };

type Props = { params: Promise<{ id: string }> };

export default async function PrintPaymentPage({ params }: Props) {
  const actor = await requireUser();
  const paymentId = idParam((await params).id);
  const view = await orNotFound(getPayment(await getDb(), actor, paymentId));
  const { billId, admissionId } = view.payment;
  const back =
    billId === null
      ? { href: `/ipd/${admissionId}`, label: 'Back to the stay' }
      : { href: `/bills/${billId}`, label: 'Back to the bill' };
  return (
    <PrintPage title="Print receipt" back={back} menu={view.billType ?? 'ipd'}>
      <PaymentDocument view={view} />
    </PrintPage>
  );
}
