import { clinicConfig } from '../../clinic.config';

/** Above pages that open without a login. Signed-in pages use the name in Settings. */
export function ClinicName() {
  return (
    <p className="mb-4 text-center text-title font-semibold">{clinicConfig.clinicName}</p>
  );
}
