/**
 * Everything that differs from one clinic to the next before its first deploy. This is
 * the only file a new clinic edits.
 *
 * The names and the ID prefix are only the first values: once the database exists, the
 * owner changes them in Settings. Pages that open without a login (sign in, expired
 * links, the browser tab) always show `clinicName` from here.
 */
export const clinicConfig: ClinicConfig = {
  clinicName: 'Your Clinic',
  /** Heads the pharmacy's bills. */
  pharmacyName: 'Your Clinic Pharmacy',
  /** Starts every patient ID: PT-000001. */
  uhidPrefix: 'PT',
  /**
   * Main buttons, links and the chosen option. White text must be easy to read on both,
   * with a contrast of at least 4.5 to 1.
   */
  accent: '#0b5a66',
  /** The same colour, darker, under the mouse. */
  accentDark: '#08464f',
};

type ClinicConfig = {
  clinicName: string;
  pharmacyName: string;
  uhidPrefix: string;
  accent: `#${string}`;
  accentDark: `#${string}`;
};
