import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { PageHeader } from '@/components/page-header';
import { Panel } from '@/components/panel';
import { startWith } from '@/components/patients/start-with';
import { NewPatientForm } from './new-patient-form';

export const metadata: Metadata = { title: 'Register patient' };

type Props = { searchParams: Promise<{ q?: string | string[] }> };

/** `?q=` is what was searched for without finding anyone. */
export default async function NewPatientPage({ searchParams }: Props) {
  await requirePermission('patient.create');
  const { q } = await searchParams;
  return (
    <div className="mx-auto max-w-[640px]">
      <PageHeader title="Register patient" />
      <Panel>
        <NewPatientForm initial={typeof q === 'string' ? startWith(q.trim()) : {}} />
      </Panel>
    </div>
  );
}
