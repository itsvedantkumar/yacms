import type { Role } from '@/auth/permissions';
import { MODE_LABELS, ROLE_LABELS } from '@/components/format';
import { formatINR } from '@/domain/money';
import { countUnits } from '@/domain/stock';
import type { PaymentMode } from '@/services/bills';
import type { AuditEntry } from '@/services/reports';

type Said = Pick<AuditEntry, 'action' | 'detail' | 'subject' | 'ipNo' | 'unit'>;

const amount = (paise = 0) => formatINR(paise);
const modeOf = (mode?: string) => MODE_LABELS[mode as PaymentMode];
const roleOf = ({ detail }: Said) => ROLE_LABELS[detail.role as Role];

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
  'appointment.cancel': ({ subject }) => `Cancelled an OPD visit of patient ${subject}`,
  'appointment.move': ({ subject }) => `Moved an OPD visit of patient ${subject}`,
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
