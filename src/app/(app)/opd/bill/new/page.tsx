import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { formKey } from '@/components/form-key';
import { Page } from '@/components/page';
import { toPatientHit } from '@/components/patients/patient-hit';
import { getDb } from '@/db/client';
import { listServices } from '@/services/catalog';
import { listDoctors } from '@/services/doctors';
import { getPatient } from '@/services/patients';
import { ServicesBillForm } from './services-bill-form';

export const metadata: Metadata = { title: 'OPD bill without a visit' };

type Props = { searchParams: Promise<{ patient?: string }> };

export default async function NewServicesBillPage({ searchParams }: Props) {
  const actor = await requirePermission('bill.create.opd');
  const params = await searchParams;
  const { patient } = params;
  const db = await getDb();
  return (
    <Page
      title="OPD bill without a visit"
      subtitle="For services only, such as a dressing or an injection. To see a doctor, make a new visit."
      back={{ href: '/opd', label: 'Back to OPD' }}
    >
      <ServicesBillForm
        key={formKey(params)}
        services={await listServices(db, actor, 'opd', { activeOnly: true })}
        doctors={await listDoctors(db, actor, { activeOnly: true })}
        initialPatient={
          patient
            ? toPatientHit(await orNotFound(getPatient(db, actor, idParam(patient))))
            : null
        }
      />
    </Page>
  );
}
