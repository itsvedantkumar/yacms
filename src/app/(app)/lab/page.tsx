import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { labWorklist } from '@/services/lab';
import { LabLinks, labBillButton } from './lab-links';
import { Worklist } from './worklist';

export const metadata: Metadata = { title: 'Lab' };

export default async function LabPage() {
  const actor = await requirePermission('lab.status');
  const jobs = await labWorklist(await getDb(), actor);
  return (
    <Page
      title="Lab"
      tabs={<LabLinks actor={actor} />}
      actions={labBillButton(actor)}
      flush
    >
      <Worklist jobs={jobs} />
    </Page>
  );
}
