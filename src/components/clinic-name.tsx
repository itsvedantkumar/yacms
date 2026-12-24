import { getPublicClinicName } from '@/services/clinic-name';
import { Brand } from './brand';

/** Above pages that open without a login. */
export async function ClinicName() {
  return <Brand name={await getPublicClinicName()} />;
}
