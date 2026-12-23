import { expect, test } from 'vitest';
import { assertCan, can, type Permission, type Role } from '@/auth/permissions';
import { ForbiddenError } from '@/domain/errors';

// Section 4 of docs/spec.md, typed out by hand: front desk, pharmacy, lab.
const TABLE: Record<Permission, [boolean, boolean, boolean]> = {
  'patient.read': [true, true, true],
  'patient.create': [true, true, true],
  'patient.update': [true, false, false],
  'appointment.manage': [true, false, false],
  'leave.manage': [true, false, false],
  'bill.create.opd': [true, false, false],
  'bill.create.ipd': [true, false, false],
  'admission.manage': [true, false, false],
  'bill.create.pharmacy': [false, true, false],
  'stock.manage': [false, true, false],
  'report.h1': [false, true, false],
  'bill.create.lab': [false, false, true],
  'lab.status': [false, false, true],
  'bill.read.opd': [true, false, false],
  'bill.read.ipd': [true, false, false],
  'bill.read.pharmacy': [true, true, false],
  'bill.read.lab': [true, false, true],
  'admission.list': [true, true, true],
  'statement.read': [true, false, false],
  'dues.read': [true, false, false],
  'report.own': [true, true, true],
  'report.all': [false, false, false],
  'money.reverse': [false, false, false],
  'settings.manage': [false, false, false],
  'user.manage': [false, false, false],
  'audit.read': [false, false, false],
};

const actor = (role: Role) => ({ id: 1, role, name: 'Test' });

test.each(Object.entries(TABLE))('%s', (name, [frontDesk, pharmacy, lab]) => {
  const permission = name as Permission;
  expect(can(actor('owner'), permission)).toBe(true);
  expect(can(actor('front_desk'), permission)).toBe(frontDesk);
  expect(can(actor('pharmacy'), permission)).toBe(pharmacy);
  expect(can(actor('lab'), permission)).toBe(lab);
});

test('assertCan throws only when the role may not', () => {
  expect(() => assertCan(actor('front_desk'), 'user.manage')).toThrow(ForbiddenError);
  expect(() => assertCan(actor('owner'), 'user.manage')).not.toThrow();
});
