import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BillDocument } from '@/components/bill-document';
import { CardPage } from '@/components/card-page';
import { ClinicName } from '@/components/clinic-name';
import { DemoBanner } from '@/components/demo-banner';
import { Message } from '@/components/message-page';
import { PrintButton } from '@/components/print-button';
import { getDb } from '@/db/client';
import { getSharedBill } from '@/services/bills';

export const metadata: Metadata = { title: 'Receipt' };

type Props = { params: Promise<{ token: string }> };

/** Public: whoever has the link sees this one bill, without a login. */
export default async function SharedReceiptPage({ params }: Props) {
  const view = await getSharedBill(await getDb(), (await params).token);
  if (view === null) notFound();
  if (view === 'expired') {
    return (
      <CardPage banner={<DemoBanner />} brand={<ClinicName />}>
        <h1 className="mb-2">Link expired</h1>
        <Message action={null}>
          This link has expired. Please ask the clinic for a fresh copy.
        </Message>
      </CardPage>
    );
  }
  return (
    <div className="min-h-dvh bg-page print:min-h-0">
      <DemoBanner />
      <main className="px-gutter py-5 print:p-0">
        <h1 className="sr-only">Receipt</h1>
        <div className="mx-auto mb-4 flex max-w-paper justify-end print:hidden">
          <PrintButton />
        </div>
        <BillDocument view={view} />
      </main>
    </div>
  );
}
