import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { previewBill } from '@/components/bill-summary';
import { dayParam } from '@/components/date-filter';
import { NEW_PATIENT } from '@/components/patients/patient-fields';
import { patientSchema } from '@/components/patients/patient-schema';
import {
  ONE_PAYMENT,
  type PaymentInput,
  paymentsInput,
} from '@/components/payment-fields';
import { PaymentLine } from '@/components/payment-line';
import {
  optionalRupeesSchema,
  paymentSchema,
  paymentsSchema,
  rupeesSchema,
} from '@/domain/form-schemas';

test('typed rupees become paise, and a wrong amount says how to type it', () => {
  expect(rupeesSchema.parse('1,250.50')).toBe(125_050);
  expect(rupeesSchema.safeParse('abc').error!.issues[0]!.message).toBe(
    'Enter an amount like 500 or 1,250.50.'
  );
  expect(rupeesSchema.safeParse('').success).toBe(false);
  expect(optionalRupeesSchema.parse(' ')).toBe(0);
});

test('an empty patient form shows every problem at once', () => {
  const { error } = patientSchema.safeParse(NEW_PATIENT);
  const fields = error!.issues.map((issue) => issue.path.join('.'));
  expect(fields.sort()).toEqual(['age', 'name', 'sex']);
});

test('an exact date of birth wins over the age, and a phone number loses its spaces', () => {
  const typed = { ...NEW_PATIENT, name: ' Asha ', sex: 'female' as const, years: '34' };
  expect(patientSchema.parse({ ...typed, phone: '+91 98765-43210' })).toMatchObject({
    name: 'Asha',
    phone: '9876543210',
    birth: { years: 34, months: 0 },
  });
  const { birth } = patientSchema.parse({ ...typed, dob: '1990-05-01' });
  expect(birth).toEqual({ dob: '1990-05-01' });
});

test('a payment that was not typed over follows the amount due', () => {
  const [cash] = ONE_PAYMENT;
  expect(paymentsInput([cash!], 50_000)).toEqual([
    { mode: 'cash', amount: '500', reference: '' },
  ]);
  const split = [
    { ...cash!, amount: '400' },
    { ...cash!, mode: 'upi' as const, reference: 'U1' },
  ];
  expect(paymentsInput(split, 100_000).map((row) => paymentSchema.parse(row))).toEqual([
    { mode: 'cash', amountPaise: 40_000, reference: '' },
    { mode: 'upi', amountPaise: 60_000, reference: 'U1' },
  ]);
});

test('a payment has at most as many parts as the form offers', () => {
  const parts = (count: number) =>
    Array.from({ length: count }, () => ({ mode: 'upi', amount: '0.01', reference: '' }));
  expect(paymentsSchema.safeParse(parts(4)).success).toBe(true);
  expect(paymentsSchema.safeParse(parts(5)).error!.issues[0]!.message).toBe(
    'Split the payment into at most 4 parts.'
  );
});

test('nothing received sends no payment, and a wrong amount still reaches the server', () => {
  const [cash] = ONE_PAYMENT;
  expect(paymentsInput([cash!], 0)).toEqual([]);
  expect(paymentsInput([{ ...cash!, amount: '0.00' }], 50_000)).toEqual([]);
  expect(paymentsInput([{ ...cash!, amount: '' }], 50_000)).toEqual([]);
  expect(paymentsInput([{ ...cash!, amount: '5x' }], 50_000)).toHaveLength(1);
});

test('the line above a main button says the sum and every mode, and nothing without money', () => {
  const lineFor = (payments: PaymentInput[]) =>
    renderToStaticMarkup(PaymentLine({ id: 'line', payments }))
      .replace(/<[^>]*>/g, '|')
      .split('|')
      .filter(Boolean);
  const cash = { mode: 'cash' as const, reference: '' };
  expect(lineFor([{ ...cash, amount: '500' }])).toEqual([
    'Payment: ₹500, Cash',
    '₹500',
    'Cash',
  ]);
  const upi = { ...cash, mode: 'upi' as const, amount: '200.50' };
  const modes = 'UPI\u00a0₹200.50, Cash\u00a0₹300';
  expect(lineFor([upi, { ...cash, amount: '300' }])).toEqual([
    `Payment: ₹500.50, ${modes}`,
    '₹500.50',
    modes,
  ]);
  expect(lineFor([])).toEqual([]);
  // Not an amount yet.
  expect(lineFor([{ ...cash, amount: '5x' }])).toEqual([]);
});

test('the preview leaves out a discount that is too large and says so', () => {
  const lines = [{ grossPaise: 50_000, gstRateBp: 0, discountable: true }];
  expect(previewBill(lines, '100').bill.totalPaise).toBe(40_000);
  const tooMuch = previewBill(lines, '501');
  expect(tooMuch.bill.totalPaise).toBe(50_000);
  expect(tooMuch.error).toMatch(/discount is more/);
});

test('a day in the address must be a real day', () => {
  expect(dayParam('2026-02-28', '2026-01-01')).toBe('2026-02-28');
  expect(dayParam('2026-02-30', '2026-01-01')).toBe('2026-01-01');
  expect(dayParam('2026-13-45', '2026-01-01')).toBe('2026-01-01');
  expect(dayParam(['2026-02-28'], '2026-01-01')).toBe('2026-01-01');
});
