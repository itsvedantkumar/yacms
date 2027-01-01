import type { Role } from '@/auth/permissions';
import type { patients } from '@/db/schema';
import { ageLabel, istDate } from '@/domain/dates';
import type { DischargeType } from '@/domain/summary';
import type { BillType } from '@/services/bills/insert';
import type { PaymentMode } from '@/services/bills/money';

type Patient = typeof patients.$inferSelect;

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'owner',
  front_desk: 'front desk',
  pharmacy: 'pharmacy',
  lab: 'lab',
  doctor: 'doctor',
};
export const BILL_TYPE_LABELS: Record<BillType, string> = {
  opd: 'OPD',
  ipd: 'IPD',
  pharmacy: 'Pharmacy',
  lab: 'Lab',
};
export const MODE_LABELS: Record<PaymentMode, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank: 'Bank',
};
/** For `ChoiceCards`. */
export const MODE_CHOICES = (Object.keys(MODE_LABELS) as PaymentMode[]).map((value) => ({
  value,
  label: MODE_LABELS[value],
}));
export const SEX_LABELS: Record<Patient['sex'], string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
};
/** In the order of the form. */
export const DISCHARGE_TYPE_LABELS: Record<DischargeType, string> = {
  routine: 'Routine discharge',
  lama: 'LAMA - Leave Against Medical Advice',
  dopr: 'DOPR - Discharge on Patient Request',
  referred: 'Referred to higher centre',
};

/** `34 y, Female`, today or on the day a paper is about. */
export function ageAndSex(
  { dob, sex }: Pick<Patient, 'dob' | 'sex'>,
  onDay?: string
): string {
  return `${ageLabel(dob, onDay)}, ${SEX_LABELS[sex]}`;
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** `2026-12-23` as `23 Dec 2026`. */
export function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return `${day} ${MONTHS[month! - 1]} ${year}`;
}

const istClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
});

/** `4:05 pm`, in India time. */
export function formatClock(at: Date): string {
  return formatTime(istClock.format(at));
}

/** `23 Dec 2026, 4:05 pm`, in India time. */
export function formatDateTime(at: Date): string {
  return `${formatDay(istDate(at))}, ${formatClock(at)}`;
}

/** The same for a narrow column, where "pm" must not stand alone in a line. */
export function formatDateTimeNarrow(at: Date): string {
  return `${formatDay(istDate(at))}, ${formatClock(at).replace(' ', '\u00a0')}`;
}

/** `16:05` or `16:05:00`, as the database gives it, as `4:05 pm`. */
export function formatTime(time: string): string {
  const [hour, minute] = time.split(':');
  const h = Number(hour);
  return `${h % 12 || 12}:${minute} ${h < 12 ? 'am' : 'pm'}`;
}
