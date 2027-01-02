import { describe, expect, test } from 'vitest';
import {
  type Actor,
  assertCan,
  can,
  OWNER_ONLY_MESSAGE,
  OWNER_ONLY_MONEY,
  type Permission,
  type Role,
  toActor,
} from '@/auth/permissions';
import { ForbiddenError } from '@/domain/errors';

// Section 4 of docs/spec.md, typed out by hand: front desk, pharmacy, lab, doctor.
const TABLE: Record<Permission, [boolean, boolean, boolean, boolean]> = {
  'patient.read': [true, true, true, false],
  'patient.create': [true, true, true, false],
  'patient.update': [true, false, false, false],
  'appointment.manage': [true, false, false, false],
  'leave.manage': [true, false, false, false],
  'bill.create.opd': [true, false, false, false],
  'bill.create.ipd': [true, false, false, false],
  'admission.manage': [true, false, false, false],
  'bill.create.pharmacy': [false, true, false, false],
  'stock.manage': [false, true, false, false],
  'report.h1': [false, true, false, false],
  'bill.create.lab': [false, false, true, false],
  'lab.status': [false, false, true, false],
  'bill.read.opd': [true, false, false, false],
  'bill.read.ipd': [true, false, false, false],
  'bill.read.pharmacy': [true, true, false, false],
  'bill.read.lab': [true, false, true, false],
  'payment.take.opd': [true, false, false, false],
  'payment.take.ipd': [true, false, false, false],
  'payment.take.pharmacy': [true, true, false, false],
  'payment.take.lab': [true, false, true, false],
  'summary.read': [true, false, false, true],
  'summary.write': [true, false, false, true],
  'summary.sign': [false, false, false, true],
  'admission.list': [true, true, true, false],
  'statement.read': [true, false, false, false],
  'dues.read': [true, false, false, false],
  'report.own': [true, true, true, false],
  'report.all': [false, false, false, false],
  'money.reverse': [false, false, false, false],
  'settings.manage': [false, false, false, false],
  'user.manage': [false, false, false, false],
  'audit.read': [false, false, false, false],
  'photo.remove': [false, false, false, false],
  'payout.enter': [true, false, false, false],
  'payout.change': [false, false, false, false],
};
const ROWS = Object.entries(TABLE) as [Permission, (typeof TABLE)[Permission]][];
/** What the owner can keep to himself, typed out by hand. */
const LOCKED: Permission[] = [
  'bill.create.opd',
  'bill.create.pharmacy',
  'bill.create.lab',
  'payment.take.opd',
  'payment.take.pharmacy',
  'payment.take.lab',
];

const actor = (role: Role, staffBilling?: boolean): Actor => ({
  ...{ id: 1, role, name: 'Test' },
  ...(staffBilling === undefined ? {} : { staffBilling }),
});
const rightsOf = (permission: Permission, staffBilling?: boolean) =>
  (['front_desk', 'pharmacy', 'lab', 'doctor'] as const).map((role) =>
    can(actor(role, staffBilling), permission)
  );

test.each(ROWS)('%s', (permission, expected) => {
  expect(can(actor('owner'), permission)).toBe(true);
  expect(rightsOf(permission)).toEqual(expected);
  expect(rightsOf(permission, true)).toEqual(expected);
});

describe('when only the owner makes bills and takes payments', () => {
  test.each(ROWS)('%s', (permission, expected) => {
    expect(can(actor('owner', false), permission)).toBe(true);
    const isLocked = LOCKED.includes(permission);
    expect(rightsOf(permission, false)).toEqual(
      isLocked ? [false, false, false, false] : expected
    );
  });

  test('the list is the OPD, pharmacy and lab money, and nothing of the IPD', () => {
    expect([...OWNER_ONLY_MONEY].sort()).toEqual([...LOCKED].sort());
  });

  test('a refused desk is told why', () => {
    expect(OWNER_ONLY_MESSAGE).toBe(
      'Only the owner makes bills and takes payments here.'
    );
    for (const permission of LOCKED) {
      const check = () => assertCan(actor('front_desk', false), permission);
      expect(check).toThrow(ForbiddenError);
      expect(check).toThrow(OWNER_ONLY_MESSAGE);
    }
    expect(() => assertCan(actor('front_desk', false), 'user.manage')).toThrow(
      'You are not allowed to do this.'
    );
    expect(() => assertCan(actor('front_desk', false), 'payment.take.ipd')).not.toThrow();
    expect(() => assertCan(actor('owner', false), 'bill.create.opd')).not.toThrow();
  });
});

test('assertCan throws only when the role may not', () => {
  expect(() => assertCan(actor('front_desk'), 'user.manage')).toThrow(ForbiddenError);
  expect(() => assertCan(actor('front_desk'), 'user.manage')).toThrow(
    'You are not allowed to do this.'
  );
  expect(() => assertCan(actor('owner'), 'user.manage')).not.toThrow();
});

test('an actor is made of the user and the billing setting, and nothing else', () => {
  const person = { id: 7, role: 'doctor', fullName: 'Dr Test', doctorId: 3 } as const;
  const user = { ...person, passwordHash: 'x' };
  expect(toActor(user, { staffBilling: false })).toEqual({
    ...{ id: 7, role: 'doctor', name: 'Dr Test' },
    ...{ doctorId: 3, staffBilling: false },
  });
});
