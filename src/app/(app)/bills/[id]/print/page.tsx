import type { Metadata } from 'next';
import { idParam, orNotFound } from '@/auth/page-access';
import { requireUser } from '@/auth/session';
import { BillDocument } from '@/components/bill-document';
import { PrintPage } from '@/components/print-page';
import { getDb } from '@/db/client';
import { getBill } from '@/services/bills';

export const metadata: Metadata = { title: 'Print bill' };

type Props = { params: Promise<{ id: string }> };

export default async function PrintBillPage({ params }: Props) {
  const actor = await requireUser();
  const billId = idParam((await params).id);
  const view = await orNotFound(getBill(await getDb(), actor, billId));
  return (
    <PrintPage
      title="Print bill"
      back={{ href: `/bills/${billId}`, label: 'Back to the bill' }}
      menu={view.bill.type}
    >
      <BillDocument view={view} />
    </PrintPage>
  );
}
