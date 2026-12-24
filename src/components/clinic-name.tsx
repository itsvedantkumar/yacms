import { clinicConfig } from '../../clinic.config';
import { Brand } from './brand';

/** Above pages that open without a login. Signed-in pages use the name in Settings. */
export function ClinicName() {
  return <Brand name={clinicConfig.clinicName} />;
}
