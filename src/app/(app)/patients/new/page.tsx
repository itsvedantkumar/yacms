import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { openText } from '@/auth/sealed-text';
import { formKey } from '@/components/form-key';
import { Page } from '@/components/page';
import { startWith } from '@/components/patients/start-with';
import { NewPatientForm } from './new-patient-form';

export const metadata: Metadata = { title: 'Register patient' };

type Props = { searchParams: Promise<{ s?: string | string[] }> };

/** `?s=` is what was searched for without finding anyone, sealed by `openSearch`. */
export default async function NewPatientPage({ searchParams }: Props) {
  await requirePermission('patient.create');
  const params = await searchParams;
  return (
    <Page
      title="Register patient"
      back={{ href: '/patients', label: 'Back to patients' }}
      width="form"
    >
      <NewPatientForm
        key={formKey(params)}
        initial={startWith(await openText(params.s))}
      />
    </Page>
  );
}
