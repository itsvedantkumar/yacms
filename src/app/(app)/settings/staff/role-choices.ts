import type { Role } from '@/auth/permissions';
import type { Choice } from '@/components/choice-cards';

export const ROLE_CHOICES: Choice<Role>[] = [
  { value: 'front_desk', label: 'Front desk: patients, OPD, IPD and payments' },
  { value: 'pharmacy', label: 'Pharmacy: medicine sales and stock' },
  { value: 'lab', label: 'Lab: lab bills, samples and reports' },
  { value: 'doctor', label: 'Doctor: discharge summaries of their own patients' },
  { value: 'owner', label: 'Owner: everything, also refunds and settings' },
];
