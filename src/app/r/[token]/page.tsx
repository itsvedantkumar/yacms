import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BillDocument } from '@/components/bill-document';
import { ClinicName } from '@/components/clinic-name';
import { DemoBanner } from '@/components/demo-banner';
import { MessagePage } from '@/components/message-page';
import { PrintButton } from '@/components/print-button';
import { getDb } from '@/db/client';
import { getSharedBill } from '@/services/bills';

export const metadata: Metadata = { title: 'Receipt' };

type Props = { params: Promise<{ token: string }> };

/** Public: whoever has the link sees this one bill, without a login. */
export default async function SharedReceiptPage({ params }: Props) {
  const view = await getSharedBill(await getDb(), (await params).token);
  if (view === null) notFound();
  return (
    <>
      <DemoBanner />
      <main className="px-3 py-4 md:py-8 print:p-0">
        {view === 'expired' ? (
          <div className="pt-12">
            <ClinicName />
            <MessagePage title="Link expired">
              This link has expired. Please ask the clinic for a fresh copy.
            </MessagePage>
          </div>
        ) : (
          <>
            <div className="mx-auto mb-4 flex max-w-[148mm] justify-end print:hidden">
              <PrintButton />
            </div>
            <BillDocument view={view} />
          </>
        )}
      </main>
    </>
  );
}
