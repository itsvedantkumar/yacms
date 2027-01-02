import type { role } from '@/db/schema';
import { ForbiddenError } from '@/domain/errors';

export type Role = (typeof role.enumValues)[number];
export type Actor = {
  id: number;
  role: Role;
  name: string;
  /** The doctor this login signs for, while that doctor is on the list. */
  doctorId?: number | null;
  /** `false` when only the owner makes bills and takes payments (`OWNER_ONLY_MONEY`). */
  staffBilling?: boolean;
  /** Set when an assistant acts for this person through a link. */
  assistantLinkId?: number;
};

export function toActor(
  user: { id: number; role: Role; fullName: string; doctorId: number | null },
  settings: { staffBilling: boolean }
): Actor {
  const { id, role, fullName: name, doctorId } = user;
  return { id, role, name, doctorId, staffBilling: settings.staffBilling };
}

/** Who may do what. The owner may do everything, so only the desks are listed. */
const DESKS = {
  'patient.read': ['front_desk', 'pharmacy', 'lab'],
  'patient.create': ['front_desk', 'pharmacy', 'lab'],
  'patient.update': ['front_desk'],
  'appointment.manage': ['front_desk'],
  'leave.manage': ['front_desk'],
  'bill.create.opd': ['front_desk'],
  'bill.create.ipd': ['front_desk'],
  'admission.manage': ['front_desk'],
  'bill.create.pharmacy': ['pharmacy'],
  'stock.manage': ['pharmacy'],
  'report.h1': ['pharmacy'],
  'bill.create.lab': ['lab'],
  'lab.status': ['lab'],
  // Viewing, printing and sharing bills of that type.
  'bill.read.opd': ['front_desk'],
  'bill.read.ipd': ['front_desk'],
  'bill.read.pharmacy': ['front_desk', 'pharmacy'],
  'bill.read.lab': ['front_desk', 'lab'],
  // Taking a payment on them.
  'payment.take.opd': ['front_desk'],
  'payment.take.ipd': ['front_desk'],
  'payment.take.pharmacy': ['front_desk', 'pharmacy'],
  'payment.take.lab': ['front_desk', 'lab'],
  // A doctor sees only the own patients: `src/services/summaries.ts` checks that.
  'summary.read': ['front_desk', 'doctor'],
  'summary.write': ['front_desk', 'doctor'],
  'summary.sign': ['doctor'],
  'admission.list': ['front_desk', 'pharmacy', 'lab'],
  'statement.read': ['front_desk'],
  'dues.read': ['front_desk'],
  'report.own': ['front_desk', 'pharmacy', 'lab'],
  'report.all': [],
  'money.reverse': [],
  'settings.manage': [],
  'user.manage': [],
  'audit.read': [],
  'photo.remove': [],
  'payout.enter': ['front_desk'],
  'payout.change': [],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof DESKS;

/** What the owner can keep to himself with the setting `staffBilling`. Never the IPD. */
export const OWNER_ONLY_MONEY: readonly Permission[] = [
  'bill.create.opd',
  'bill.create.pharmacy',
  'bill.create.lab',
  'payment.take.opd',
  'payment.take.pharmacy',
  'payment.take.lab',
];
export const OWNER_ONLY_MESSAGE = 'Only the owner makes bills and takes payments here.';

const isLocked = (actor: Actor, permission: Permission) =>
  actor.staffBilling === false && OWNER_ONLY_MONEY.includes(permission);

export function can(actor: Actor, permission: Permission): boolean {
  if (actor.role === 'owner') return true;
  const desks: readonly Role[] = DESKS[permission];
  return !isLocked(actor, permission) && desks.includes(actor.role);
}

export function assertCan(actor: Actor, permission: Permission): void {
  if (can(actor, permission)) return;
  throw isLocked(actor, permission)
    ? new ForbiddenError(OWNER_ONLY_MESSAGE)
    : new ForbiddenError();
}
