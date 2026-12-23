import { toPatientHit } from '@/components/patients/patient-hit';
import { searchPatients } from '@/services/patients';
import { searchRoute } from '../../search-route';

export const POST = searchRoute(async (db, actor, text) =>
  (await searchPatients(db, actor, text)).map(toPatientHit)
);
