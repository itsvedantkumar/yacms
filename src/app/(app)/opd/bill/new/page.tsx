import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { PageHeader } from '@/components/page-header';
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
  const { patient } = await searchParams;
  const db = await getDb();
  return (
    <>
      <PageHeader
        title="OPD bill without a visit"
        subtitle="For services only, such as a dressing or an injection. To see a doctor, make a new OPD visit."
      />
      <ServicesBillForm
        services={await listServices(db, actor, 'opd', { activeOnly: true })}
        doctors={await listDoctors(db, actor, { activeOnly: true })}
        initialPatient={
          patient
            ? toPatientHit(await orNotFound(getPatient(db, actor, idParam(patient))))
            : null
        }
      />
    </>
  );
}
