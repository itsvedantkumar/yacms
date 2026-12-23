import type { role } from '@/db/schema';
import { ForbiddenError } from '@/domain/errors';

export type Role = (typeof role.enumValues)[number];
export type Actor = { id: number; role: Role; name: string };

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
  // Viewing, printing, sharing and taking a payment on bills of that type.
  'bill.read.opd': ['front_desk'],
  'bill.read.ipd': ['front_desk'],
  'bill.read.pharmacy': ['front_desk', 'pharmacy'],
  'bill.read.lab': ['front_desk', 'lab'],
  'admission.list': ['front_desk', 'pharmacy', 'lab'],
  'statement.read': ['front_desk'],
  'dues.read': ['front_desk'],
  'report.own': ['front_desk', 'pharmacy', 'lab'],
  'report.all': [],
  'money.reverse': [],
  'settings.manage': [],
  'user.manage': [],
  'audit.read': [],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof DESKS;

export function can(actor: Actor, permission: Permission): boolean {
  const desks: readonly Role[] = DESKS[permission];
  return actor.role === 'owner' || desks.includes(actor.role);
}

export function assertCan(actor: Actor, permission: Permission): void {
  if (!can(actor, permission)) throw new ForbiddenError();
}
