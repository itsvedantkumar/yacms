import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { PageHeader } from '@/components/page-header';
import { getDb } from '@/db/client';
import { labWorklist } from '@/services/lab';
import { Worklist } from './worklist';

export const metadata: Metadata = { title: 'Samples and reports' };

export default async function LabPage() {
  const actor = await requirePermission('lab.status');
  const jobs = await labWorklist(await getDb(), actor);
  return (
    <>
      <PageHeader title="Samples and reports">
        <LinkButton href="/lab/bill/new" variant="primary">
          New lab bill
        </LinkButton>
      </PageHeader>
      <Worklist jobs={jobs} />
    </>
  );
}
