import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { PageHeader } from '@/components/page-header';
import { toPatientHit } from '@/components/patients/patient-hit';
import { getDb } from '@/db/client';
import { getOpenAdmission } from '@/services/admissions';
import { listDoctors } from '@/services/doctors';
import { getPatient } from '@/services/patients';
import { saleTaxRules } from '@/services/stock';
import { SaleForm } from './sale-form';

export const metadata: Metadata = { title: 'New sale' };

type Props = { searchParams: Promise<{ patient?: string }> };

export default async function NewSalePage({ searchParams }: Props) {
  const actor = await requirePermission('bill.create.pharmacy');
  const db = await getDb();
  const { patient: patientId } = await searchParams;
  const patient = patientId
    ? await orNotFound(getPatient(db, actor, idParam(patientId)))
    : null;
  const [admission, doctors, taxRules] = await Promise.all([
    patient && getOpenAdmission(db, actor, patient.id),
    listDoctors(db, actor, { activeOnly: true }),
    saleTaxRules(db, actor),
  ]);
  return (
    <>
      <PageHeader title="New sale" />
      <SaleForm
        initialPatient={patient && toPatientHit(patient)}
        initialAdmission={admission}
        doctors={doctors.map(({ id, name }) => ({ id, name }))}
        taxRules={taxRules}
      />
    </>
  );
}
