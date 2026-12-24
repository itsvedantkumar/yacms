import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { formKey } from '@/components/form-key';
import { Page } from '@/components/page';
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
  const params = await searchParams;
  const { patient: patientId } = params;
  const patient = patientId
    ? await orNotFound(getPatient(db, actor, idParam(patientId)))
    : null;
  const [admission, doctors, taxRules] = await Promise.all([
    patient && getOpenAdmission(db, actor, patient.id),
    listDoctors(db, actor, { activeOnly: true }),
    saleTaxRules(db, actor),
  ]);
  return (
    <Page title="New sale" back={{ href: '/pharmacy', label: 'Back to Pharmacy' }} flush>
      <SaleForm
        key={formKey(params)}
        initialPatient={patient && toPatientHit(patient)}
        initialAdmission={admission}
        doctors={doctors.map(({ id, name }) => ({ id, name }))}
        taxRules={taxRules}
      />
    </Page>
  );
}
