import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { can } from '@/auth/permissions';
import { LinkButton } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { formKey } from '@/components/form-key';
import { Page } from '@/components/page';
import { toPatientHit } from '@/components/patients/patient-hit';
import { getDb } from '@/db/client';
import { listServices } from '@/services/catalog';
import { listDoctors } from '@/services/doctors';
import { getPatient } from '@/services/patients';
import { LabBillForm } from './lab-bill-form';

export const metadata: Metadata = { title: 'New lab bill' };

type Props = { searchParams: Promise<{ patient?: string | string[] }> };

export default async function NewLabBillPage({ searchParams }: Props) {
  const actor = await requirePermission('bill.create.lab');
  const params = await searchParams;
  const { patient: patientParam } = params;
  const db = await getDb();
  const patient =
    patientParam === undefined
      ? null
      : await orNotFound(getPatient(db, actor, idParam(String(patientParam))));
  const tests = await listServices(db, actor, 'lab', { activeOnly: true });
  const doctors = await listDoctors(db, actor, { activeOnly: true });
  return (
    <Page
      title="New lab bill"
      back={{ href: '/lab', label: 'Back to Lab' }}
      flush={tests.length > 0}
    >
      {tests.length === 0 ? (
        <EmptyState
          title="There are no lab tests yet"
          action={
            can(actor, 'settings.manage') && (
              <LinkButton href="/settings/services?dept=lab">
                Add tests to the price list
              </LinkButton>
            )
          }
        >
          {!can(actor, 'settings.manage') &&
            'The owner adds them to the price list in Settings.'}
        </EmptyState>
      ) : (
        <LabBillForm
          key={formKey(params)}
          initialPatient={patient && toPatientHit(patient)}
          tests={tests.map(({ id, name, pricePaise }) => ({ id, name, pricePaise }))}
          doctors={doctors.map(({ id, name }) => ({ id, name }))}
        />
      )}
    </Page>
  );
}
