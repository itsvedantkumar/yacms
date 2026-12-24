import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { formKey } from '@/components/form-key';
import { Page } from '@/components/page';
import { toPatientHit } from '@/components/patients/patient-hit';
import { getDb } from '@/db/client';
import { listAdmitted } from '@/services/admissions';
import { listDoctors } from '@/services/doctors';
import { getPatient } from '@/services/patients';
import { AdmitForm } from './admit-form';

export const metadata: Metadata = { title: 'Admit patient' };

type Props = { searchParams: Promise<{ patient?: string | string[] }> };

export default async function AdmitPage({ searchParams }: Props) {
  const actor = await requirePermission('admission.manage');
  const db = await getDb();
  const params = await searchParams;
  const { patient } = params;
  const initialPatient =
    typeof patient === 'string'
      ? toPatientHit(await orNotFound(getPatient(db, actor, idParam(patient))))
      : null;
  const doctors = await listDoctors(db, actor, { activeOnly: true });
  const admitted = await listAdmitted(db, actor);
  return (
    <Page
      title="Admit patient"
      back={{ href: '/ipd', label: 'Back to IPD' }}
      width="form"
    >
      <AdmitForm
        key={formKey(params)}
        initialPatient={initialPatient}
        doctors={doctors.map(({ id, name, speciality }) => ({ id, name, speciality }))}
        openStays={admitted.map((row) => ({ id: row.id, patientId: row.patient.id }))}
      />
    </Page>
  );
}
