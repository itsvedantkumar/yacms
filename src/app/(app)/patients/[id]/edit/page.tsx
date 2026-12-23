import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { PageHeader } from '@/components/page-header';
import { Panel } from '@/components/panel';
import { getDb } from '@/db/client';
import { getPatient } from '@/services/patients';
import { draftOf } from './draft';
import { EditPatientForm } from './edit-patient-form';

export const metadata: Metadata = { title: 'Edit patient' };

type Props = { params: Promise<{ id: string }> };

export default async function EditPatientPage({ params }: Props) {
  const actor = await requirePermission('patient.update');
  const patientId = idParam((await params).id);
  const patient = await orNotFound(getPatient(await getDb(), actor, patientId));
  return (
    <div className="mx-auto max-w-[640px]">
      <PageHeader title="Edit patient" subtitle={`Patient ID ${patient.uhid}`} />
      <Panel>
        <EditPatientForm patientId={patient.id} initial={draftOf(patient)} />
      </Panel>
    </div>
  );
}
