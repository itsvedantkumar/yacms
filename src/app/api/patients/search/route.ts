import { type FoundPatient, toPatientHit } from '@/components/patients/patient-hit';
import { owedByPatient } from '@/services/patient-history';
import { searchPatients } from '@/services/patients';
import { searchRoute } from '../../search-route';

export const POST = searchRoute<FoundPatient>(async (db, actor, text) => {
  const patients = await searchPatients(db, actor, text);
  const owed = await owedByPatient(
    db,
    actor,
    patients.map(({ id }) => id)
  );
  return patients.map((patient) => ({
    ...toPatientHit(patient),
    owedPaise: owed.get(patient.id) ?? 0,
  }));
});
