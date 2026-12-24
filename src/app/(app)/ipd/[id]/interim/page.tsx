import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { PrintPage } from '@/components/print-page';
import { getDb } from '@/db/client';
import { getAdmission } from '@/services/admissions';
import { InterimBill } from './interim-bill';

export const metadata: Metadata = { title: 'Interim bill' };

type Props = { params: Promise<{ id: string }> };

export default async function InterimPage({ params }: Props) {
  const actor = await requirePermission('admission.manage');
  const admissionId = idParam((await params).id);
  const view = await orNotFound(getAdmission(await getDb(), actor, admissionId));
  // After discharge the final bill is the only right one to hand out.
  if (view.finalBill) redirect(`/bills/${view.finalBill.id}/print`);
  return (
    <PrintPage
      title="Interim bill"
      back={{ href: `/ipd/${admissionId}`, label: 'Back to the stay' }}
    >
      <InterimBill view={view} printedBy={actor.name} />
    </PrintPage>
  );
}
