import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { formKey } from '@/components/form-key';
import { Page } from '@/components/page';
import { startWith } from '@/components/patients/start-with';
import { NewPatientForm } from './new-patient-form';

export const metadata: Metadata = { title: 'Register patient' };

type Props = { searchParams: Promise<{ q?: string | string[] }> };

/** `?q=` is what was searched for without finding anyone. */
export default async function NewPatientPage({ searchParams }: Props) {
  await requirePermission('patient.create');
  const params = await searchParams;
  const { q } = params;
  return (
    <Page
      title="Register patient"
      back={{ href: '/patients', label: 'Back to patients' }}
      width="form"
    >
      <NewPatientForm
        key={formKey(params)}
        initial={typeof q === 'string' ? startWith(q.trim()) : {}}
      />
    </Page>
  );
}
