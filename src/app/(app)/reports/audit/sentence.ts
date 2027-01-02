import type { Role } from '@/auth/permissions';
import { formatDay, MODE_LABELS, ROLE_LABELS } from '@/components/format';
import { formatINR } from '@/domain/money';
import { countUnits, formatExpiry } from '@/domain/stock';
import type { PaymentMode } from '@/services/bills';
import type { AuditEntry } from '@/services/reports';

/** With words for what is no longer in the database. */
type Said = Pick<AuditEntry, 'detail' | 'entityId' | 'signsFor'> &
  Record<'subject' | 'ipNo' | 'unit' | 'batchNo', string>;

const amount = (paise = 0) => formatINR(paise);
const modeOf = (mode?: string) => MODE_LABELS[mode as PaymentMode];
const roleOf = ({ detail }: Said) => ROLE_LABELS[detail.role as Role];
const dayOf = ({ detail: { toDate } }: Said) =>
  toDate ? formatDay(toDate) : 'an unknown day';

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

export const SENTENCES: Record<string, (entry: Said) => string> = {
  login: () => 'Signed in',
  'login.failed': ({ entityId, subject }) =>
    entityId
      ? `Wrong password for ${subject}`
      : 'Someone tried to sign in with a username that does not exist',
  setup: () => 'Set up the clinic',
  'user.create': (entry) => `Added ${entry.subject} to the staff as ${roleOf(entry)}`,
  'user.set_role': (entry) => `Changed the role of ${entry.subject} to ${roleOf(entry)}`,
  'user.reset_password': ({ subject }) => `Gave ${subject} a new temporary password`,
  'user.change_password': () => 'Changed their own password',
  'user.activate': ({ subject }) => `Let ${subject} sign in again`,
  'user.deactivate': ({ subject }) => `Stopped ${subject} from signing in`,
  'user.rename': ({ subject }) => `Changed the name of ${subject}`,
  'user.set_doctor': ({ subject, signsFor }) =>
    signsFor
      ? `Let ${subject} sign discharge summaries as ${signsFor}`
      : `Stopped ${subject} from signing discharge summaries`,
  'assistant_link.create': ({ subject }) => `Made the assistant link ${subject}`,
  'assistant_link.revoke': ({ subject }) => `Turned off the assistant link ${subject}`,
  'assistant_link.extend': ({ subject }) =>
    `Let the assistant link ${subject} answer questions and change visits`,
  'assistant_link.restrict': ({ subject }) =>
    `Stopped the assistant link ${subject} from answering questions and changing visits`,
  // Once for each 24 hours in which it did.
  'assistant_link.names': () => 'Read names of patients or what they owe',
  'app_request.send': () => 'Asked for a change to the app',

  'bill.create': ({ subject, detail: { totalPaise, discountPaise, paidPaise } }) =>
    [
      `Made bill ${subject} of ${amount(totalPaise)}`,
      discountPaise && ` after a discount of ${amount(discountPaise)}`,
      paidPaise && `, ${amount(paidPaise)} paid`,
    ]
      .filter(Boolean)
      .join(''),
  'bill.add_items': ({ subject, detail: { addedPaise, totalPaise, paidPaise } }) =>
    [
      `Added items of ${amount(addedPaise)} to bill ${subject}, now ${amount(totalPaise)}`,
      paidPaise && `, ${amount(paidPaise)} paid`,
    ]
      .filter(Boolean)
      .join(''),
  'bill.cancel': ({ subject, detail }) =>
    `Cancelled bill ${subject} of ${amount(detail.totalPaise)}`,
  'payment.take': ({ subject, detail: { amountPaise, mode, admissionId } }) =>
    `Took ${admissionId ? 'a deposit of ' : ''}${amount(amountPaise)} (${modeOf(mode)}), receipt ${subject}`,
  'payment.refund': ({ subject, detail }) =>
    `Refunded ${amount(detail.amountPaise)} (${modeOf(detail.mode)}), voucher ${subject}`,
  'payment.correct_mode': ({ subject, detail }) =>
    `Corrected ${amount(detail.amountPaise)} on receipt ${subject} from ${modeOf(detail.fromMode)} to ${modeOf(detail.mode)}`,
  'share_link.create': ({ subject }) => `Made a link to share bill ${subject}`,
  'share_link.revoke': ({ subject }) => `Turned off the links to bill ${subject}`,
  'admission.create': ({ ipNo }) => `Admitted a patient, admission ${ipNo}`,
  'admission.update': ({ ipNo }) => `Changed the stay details of admission ${ipNo}`,
  'admission.discharge': ({ ipNo }) => `Discharged the patient of admission ${ipNo}`,
  'charge.add': ({ subject, ipNo }) => `Added the charge ${subject} to admission ${ipNo}`,
  'charge.repeat': ({ ipNo, detail: { count } }) =>
    `Added ${count} ${count === 1 ? 'charge' : 'charges'} of the last day again to admission ${ipNo}`,
  'charge.remove': ({ subject, detail, ipNo }) =>
    `Removed the charge ${subject} of ${amount(detail.amountPaise)} from admission ${ipNo}`,
  'payout_split.create': ({ ipNo, detail: { amountPaise, count } }) =>
    `Entered the payout split of admission ${ipNo}: ${amount(amountPaise)} in ${count} ${count === 1 ? 'row' : 'rows'}`,
  'payout_split.update': ({ ipNo, detail: { fromPaise, amountPaise } }) =>
    `Changed the payout split of admission ${ipNo} from ${amount(fromPaise)} to ${amount(amountPaise)}`,
  'payout_split.remove': ({ ipNo, detail }) =>
    `Removed the payout split of admission ${ipNo} of ${amount(detail.fromPaise)}`,
  'summary.create': ({ ipNo }) => `Started the discharge summary of admission ${ipNo}`,
  'summary.sign': ({ ipNo, detail: { version = 1 } }) =>
    `Signed the discharge summary of admission ${ipNo}${version > 1 ? `, version ${version}` : ''}`,
  'summary.sign_failed': ({ ipNo }) =>
    `Wrong password for signing the discharge summary of admission ${ipNo}`,
  'summary.reopen': ({ ipNo, detail: { version } }) =>
    `Opened the discharge summary of admission ${ipNo} again to correct it, now version ${version}`,
  'patient.create': ({ subject }) => `Registered patient ${subject}`,
  'patient.update': ({ subject, detail: { fields = [] } }) =>
    `Changed the ${wordsFor(fields)} of patient ${subject}`,
  // Whether it was then sent, WhatsApp does not tell.
  'patient.welcome': ({ subject }) =>
    `Opened the welcome message for patient ${subject} in WhatsApp`,
  'appointment.review_ask': ({ subject }) =>
    `Opened the Google review request for patient ${subject} in WhatsApp`,
  // Only through an assistant: the desk's own bookings are not logged.
  'appointment.book': (entry) =>
    `Booked an OPD visit of patient ${entry.subject} for ${dayOf(entry)}`,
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
    const [count, pack] = [units, packSize].map((qty) => countUnits(qty, unit));
    return `Added ${count} of ${subject} to the stock, batch ${batchNo}, MRP ${amount(packMrpPaise)} for ${pack}`;
  },
  'stock.adjust': ({ subject, unit, detail: { qtyDelta = 0 } }) => {
    const count = countUnits(Math.abs(qtyDelta), unit);
    return qtyDelta < 0
      ? `Took ${count} of ${subject} out of stock`
      : `Added ${count} of ${subject} to the stock`;
  },
  'batch.update': ({ subject, batchNo, detail: { from, to } }) => {
    const [before, after] = [from?.mfgDate, to?.mfgDate].map((mfgDate) =>
      mfgDate ? formatExpiry(mfgDate) : 'empty'
    );
    return `Changed the manufacturing date of ${subject}, batch ${batchNo}, from ${before} to ${after}`;
  },

  'photo.add': ({ subject, detail: { kind, photos = 1 } }) =>
    `Kept ${photos} ${photos === 1 ? 'photo' : 'photos'} of ${
      kind === 'prescription'
        ? `a prescription of patient ${subject}`
        : "a supplier's bill with a delivery"
    }`,
  'photo.remove': ({ subject, detail: { kind } }) =>
    kind === 'prescription'
      ? `Removed a photo of a prescription of patient ${subject}`
      : "Removed a photo of a supplier's bill",

  'settings.update': () => 'Changed the clinic details',
  'settings.staff_billing': ({ detail: { staffBilling } }) =>
    `Let ${staffBilling ? 'the staff' : 'only the owner'} make bills and take payments in OPD, lab and pharmacy`,
  'doctor.create': ({ subject }) => `Added ${subject} to the doctors`,
  'doctor.update': ({ subject }) => `Changed the details of ${subject}`,
  'doctor.activate': ({ subject }) => `Put ${subject} back on the list of doctors`,
  'doctor.deactivate': ({ subject }) => `Removed ${subject} from the doctors`,
  // Only through an assistant, as `appointment.book`.
  'doctor.away': (entry) => `Marked ${entry.subject} away on ${dayOf(entry)}`,
  'doctor.back': (entry) => `Marked ${entry.subject} back on ${dayOf(entry)}`,
  'sitting.add': ({ subject }) => `Added a sitting for ${subject}`,
  'sitting.update': ({ subject }) => `Changed a sitting of ${subject}`,
  'sitting.remove': ({ subject }) => `Removed a sitting of ${subject}`,
  'service.create': ({ subject, detail }) =>
    `Added ${subject} to the price list at ${amount(detail.pricePaise)}`,
  'service.update': ({ subject, detail }) =>
    `Changed ${subject} on the price list, now ${amount(detail.pricePaise)}`,
  'service.activate': ({ subject }) => `Put ${subject} back on the price list`,
  'service.deactivate': ({ subject }) => `Took ${subject} off the price list`,
  'payout_head.create': ({ subject }) => `Added ${subject} to the payout heads`,
  'payout_head.update': ({ subject }) => `Changed the payout head ${subject}`,
  'payout_head.activate': ({ subject }) => `Put ${subject} back on the payout heads`,
  'payout_head.deactivate': ({ subject }) => `Took ${subject} off the payout heads`,
};

const REMOVED = 'a removed record';

/** What was done, in words that go with the name of the person. */
export function auditSentence(entry: AuditEntry): string {
  const { action, detail, subject, ipNo, unit, batchNo, signsFor } = entry;
  const say = SENTENCES[action];
  if (!say) return `${action} ${subject ?? ''}`.trim();
  return say({
    ...entry,
    subject: subject ?? REMOVED,
    ipNo: ipNo ?? REMOVED,
    unit: unit ?? 'unit',
    batchNo: batchNo ?? 'no longer known',
    // Without a doctor in the log it is right that there is none.
    signsFor: signsFor ?? (detail.doctorId ? REMOVED : null),
  });
}

/** The page of the record it is about, if there is one. */
export function auditHref(entry: AuditEntry): string | null {
  const { billId, paymentId, admissionId, patientId, medicineId } = entry;
  if (billId) return `/bills/${billId}`;
  if (paymentId) return `/payments/${paymentId}/print`;
  if (admissionId) return `/ipd/${admissionId}`;
  if (patientId) return `/patients/${patientId}`;
  if (medicineId) return `/pharmacy/medicines/${medicineId}`;
  if (entry.detail.deliveryId) return `/pharmacy/deliveries/${entry.detail.deliveryId}`;
  return null;
}

/** About records whose reason was written later, for being cancelled. */
const WITHOUT_REASON = [
  'bill.create',
  'bill.add_items',
  'share_link.create',
  'share_link.revoke',
  'charge.add',
  'appointment.follow_up_override',
  'appointment.review_ask',
];

/** What was written at the time, unless the sentence says it already. */
export function auditReason({ action, detail, reason }: AuditEntry): string | null {
  return WITHOUT_REASON.includes(action) || detail.toDate ? null : reason;
}
