import type { Role } from '@/auth/permissions';
import { formatDay, MODE_LABELS, ROLE_LABELS } from '@/components/format';
import { formatINR } from '@/domain/money';
import { countUnits } from '@/domain/stock';
import type { PaymentMode } from '@/services/bills';
import type { AuditEntry } from '@/services/reports';

type Said = Pick<AuditEntry, 'action' | 'detail' | 'subject' | 'ipNo' | 'unit'>;

const amount = (paise = 0) => formatINR(paise);
const modeOf = (mode?: string) => MODE_LABELS[mode as PaymentMode];
const roleOf = ({ detail }: Said) => ROLE_LABELS[detail.role as Role];

/** Columns by the words of the forms. The age is kept in two. */
const FIELD_WORDS: Record<string, string> = {
  dob: 'age',
  dobEstimated: 'age',
  phone: 'phone number',
  guardianName: "guardian's name",
  hsn: 'HSN code',
  reorderLevel: 'running-low level',
};
const listOf = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const wordsFor = (fields: string[]) =>
  listOf.format(new Set(fields.map((name) => FIELD_WORDS[name] ?? name)));

/** What a change of a medicine comes to, the rules for its sale first. */
function medicineChanges({ fields = [], from = {}, to = {} }: Said['detail']): string {
  const others = fields.filter((name) => !(name in to));
  const changes = [
    to.scheduleH1 !== undefined && `${to.scheduleH1 ? 'now' : 'no longer'} Schedule H1`,
    to.gstRateBp !== undefined &&
      `GST from ${from.gstRateBp! / 100}% to ${to.gstRateBp / 100}%`,
    to.isActive !== undefined && (to.isActive ? 'sold again' : 'no longer sold'),
    others.length > 0 && `new ${wordsFor(others)}`,
  ];
  return changes.filter(Boolean).join(', ');
}

/** The days before a visit in which a new visit would have made it a follow-up. */
function followUpTime(days: number): string {
  if (days === 0) return 'on the same day';
  return days === 1 ? 'in the day before' : `in the ${days} days before`;
}

const SENTENCES: Record<string, (entry: Said) => string> = {
  login: () => 'Signed in',
  'login.failed': ({ subject }) =>
    subject
      ? `Wrong password for ${subject}`
      : 'Someone tried to sign in with a username that does not exist',
  setup: () => 'Set up the clinic',
  'user.create': (entry) => `Added ${entry.subject} to the staff as ${roleOf(entry)}`,
  'user.set_role': (entry) => `Changed the role of ${entry.subject} to ${roleOf(entry)}`,
  'user.reset_password': ({ subject }) => `Gave ${subject} a new temporary password`,
  'user.change_password': () => 'Changed their own password',
  'user.activate': ({ subject }) => `Let ${subject} sign in again`,
  'user.deactivate': ({ subject }) => `Stopped ${subject} from signing in`,

  'bill.cancel': ({ subject, detail }) =>
    `Cancelled bill ${subject} of ${amount(detail.totalPaise)}`,
  'payment.refund': ({ subject, detail }) =>
    `Gave back ${amount(detail.amountPaise)} (${modeOf(detail.mode)}), voucher ${subject}`,
  'payment.correct_mode': ({ subject, detail }) =>
    `Corrected ${amount(detail.amountPaise)} on receipt ${subject} from ${modeOf(detail.fromMode)} to ${modeOf(detail.mode)}`,
  'share_link.create': ({ subject }) => `Made a link to share bill ${subject}`,
  'admission.update': ({ ipNo }) => `Changed the stay details of admission ${ipNo}`,
  'charge.remove': ({ subject, detail, ipNo }) =>
    `Removed the charge ${subject} of ${amount(detail.amountPaise)} from admission ${ipNo}`,
  'patient.update': ({ subject, detail: { fields = [] } }) =>
    `Changed the ${wordsFor(fields)} of patient ${subject}`,
  'appointment.cancel': ({ subject }) => `Cancelled an OPD visit of patient ${subject}`,
  'appointment.move': ({ subject, detail: { fromDate, toDate, billNo } }) =>
    [
      `Moved an OPD visit of patient ${subject}`,
      fromDate && toDate && ` from ${formatDay(fromDate)} to ${formatDay(toDate)}`,
      billNo && `, with bill ${billNo}`,
    ]
      .filter(Boolean)
      .join(''),
  'appointment.follow_up_override': ({ subject, detail: { followUpDays = 0 } }) =>
    `Booked a follow-up for patient ${subject} with no new visit to the same doctor ${followUpTime(followUpDays)}`,
  'medicine.create': ({ subject, detail: { scheduleH1, gstRateBp = 0 } }) =>
    `Added the medicine ${subject}${scheduleH1 ? ', Schedule H1' : ''}, GST ${gstRateBp / 100}%`,
  'medicine.update': ({ subject, detail }) =>
    `Changed the medicine ${subject}: ${medicineChanges(detail)}`,
  'stock.receive': ({ subject, unit, detail }) => {
    const { units = 0, batchNo, packSize = 1, packMrpPaise } = detail;
    // Like a correction, it is about a batch.
    const [count, pack] = [units, packSize].map((qty) => countUnits(qty, unit!));
    return `Added ${count} of ${subject} to the stock, batch ${batchNo}, MRP ${amount(packMrpPaise)} for ${pack}`;
  },
  'stock.adjust': ({ subject, unit, detail: { qtyDelta = 0 } }) => {
    // The entry is about a batch, so it always has the unit of its medicine.
    const count = countUnits(Math.abs(qtyDelta), unit!);
    return qtyDelta < 0
      ? `Took ${count} of ${subject} out of stock`
      : `Added ${count} of ${subject} to the stock`;
  },

  'settings.update': () => 'Changed the clinic details',
  'doctor.create': ({ subject }) => `Added ${subject} to the doctors`,
  'doctor.update': ({ subject }) => `Changed the details of ${subject}`,
  'doctor.activate': ({ subject }) => `Put ${subject} back on the list of doctors`,
  'doctor.deactivate': ({ subject }) => `Removed ${subject} from the doctors`,
  'sitting.add': ({ subject }) => `Added a sitting for ${subject}`,
  'sitting.update': ({ subject }) => `Changed a sitting of ${subject}`,
  'sitting.remove': ({ subject }) => `Removed a sitting of ${subject}`,
  'service.create': ({ subject, detail }) =>
    `Added ${subject} to the price list at ${amount(detail.pricePaise)}`,
  'service.update': ({ subject, detail }) =>
    `Changed ${subject} on the price list, now ${amount(detail.pricePaise)}`,
  'service.activate': ({ subject }) => `Put ${subject} back on the price list`,
  'service.deactivate': ({ subject }) => `Took ${subject} off the price list`,
};

/** What was done, in words that go with the name of the person. */
export function auditSentence(entry: Said): string {
  const say = SENTENCES[entry.action];
  return say ? say(entry) : `${entry.action} ${entry.subject ?? ''}`.trim();
}

/** The page of the record it is about, if there is one. */
export function auditHref(entry: AuditEntry): string | null {
  const { billId, paymentId, admissionId, patientId, medicineId } = entry;
  if (billId) return `/bills/${billId}`;
  if (paymentId) return `/payments/${paymentId}/print`;
  if (admissionId) return `/ipd/${admissionId}`;
  if (patientId) return `/patients/${patientId}`;
  if (medicineId) return `/pharmacy/medicines/${medicineId}`;
  return null;
}

/** About records whose reason was written later, for being cancelled. */
const WITHOUT_REASON = ['share_link.create', 'appointment.follow_up_override'];

/** What was written at the time, unless the sentence says it already. */
export function auditReason({ action, detail, reason }: AuditEntry): string | null {
  return WITHOUT_REASON.includes(action) || detail.toDate ? null : reason;
}
