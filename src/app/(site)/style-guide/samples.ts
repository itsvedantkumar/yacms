import type { PatientHit } from '@/components/patients/patient-hit';
import type { PaymentView } from '@/services/bills';
import type { BillView } from '@/services/bills/views';

/* Made-up people and bills, like those of the demo clinic (scripts/demo/catalog.ts). */

export const ASHA: PatientHit = {
  id: 28,
  uhid: 'PT-000028',
  name: 'Asha Example',
  sex: 'female',
  dob: '1992-03-14',
  phone: '9000000028',
};
export const LONG_NAME: PatientHit = {
  id: 31,
  uhid: 'PT-000031',
  name: 'Lakshmi Venkatanarasimharajuvaripeta Subrahmanyeswari Placeholder',
  sex: 'female',
  dob: '1955-08-02',
  phone: null,
};
export const PATIENTS: PatientHit[] = [
  ASHA,
  {
    id: 17,
    uhid: 'PT-000017',
    name: 'Ashok Specimen',
    sex: 'male',
    dob: '1987-11-20',
    phone: '9000000017',
  },
  LONG_NAME,
];

const AT = new Date('2026-12-23T11:05:00+05:30');
const SELLER: BillView['seller'] = {
  name: 'Example Clinic',
  address: '12 Sample Road, Exampleville 400001',
  phone: '90000 00000',
  gstin: null,
  registrationNo: 'EX/2026/0042',
  drugLicenceNo: null,
  footer: 'Get well soon.',
};

const NO_ITEM = {
  billId: 214,
  qty: 1,
  discountPaise: 0,
  gstRateBp: 0,
  taxPaise: 0,
  hsnSac: null,
  serviceId: null,
  medicineId: null,
  batchId: null,
  batchNo: null,
  expiry: null,
  manufacturer: null,
  scheduleH1: false,
  doctorId: null,
  shareBp: null,
  linkedBillId: null,
  addedAt: null,
  requestId: null,
  date: null,
};
function item(
  lineNo: number,
  kind: BillView['items'][number]['kind'],
  description: string,
  paise: number
): BillView['items'][number] {
  return {
    ...NO_ITEM,
    id: lineNo,
    lineNo,
    kind,
    description,
    unitPricePaise: paise,
    grossPaise: paise,
    amountPaise: paise,
    taxablePaise: paise,
  };
}

const PAYMENT: PaymentView['payment'] = {
  id: 1,
  receiptNo: 'RCP/26-27/000214',
  requestId: '00000000-0000-4000-8000-000000000001',
  kind: 'payment',
  mode: 'upi',
  amountPaise: 45_000,
  reference: '435200000214',
  patientId: LONG_NAME.id,
  billId: 214,
  admissionId: null,
  reason: null,
  receivedBy: 1,
  createdAt: AT,
  receivedByName: 'Demo Front Desk',
};

export const BILL: BillView = {
  bill: {
    id: 214,
    billNo: 'OPD/26-27/000214',
    requestId: '00000000-0000-4000-8000-000000000002',
    type: 'opd',
    status: 'issued',
    docTitle: 'Bill of Supply',
    sellerGstin: null,
    taxed: false,
    patientId: LONG_NAME.id,
    doctorId: 1,
    prescriberName: null,
    appointmentId: 1,
    admissionId: null,
    onIpdAccount: false,
    settledInBillId: null,
    labStatus: null,
    subtotalPaise: 65_000,
    discountPaise: 5_000,
    discountReason: 'Senior citizen',
    taxablePaise: 60_000,
    taxPaise: 0,
    roundOffPaise: 0,
    totalPaise: 60_000,
    paidPaise: 45_000,
    balancePaise: 15_000,
    createdBy: 1,
    createdAt: AT,
    cancelledBy: null,
    cancelledAt: null,
    cancelReason: null,
  },
  items: [
    item(1, 'consultation', 'New consultation', 30_000),
    item(2, 'service', 'ECG, 12 lead', 35_000),
    item(3, 'service', 'Blood pressure check', 0),
  ],
  payments: [{ ...PAYMENT, correctedFrom: null }],
  patient: LONG_NAME,
  doctor: {
    id: 1,
    name: 'Dr Demo One',
    speciality: 'General Medicine',
    qualification: 'MBBS, MD (Medicine)',
    registrationNo: 'EX-10001',
  },
  tokenNo: 4,
  followUp: { feePaise: 0, lastDay: '2026-12-30' },
  ipNo: null,
  stay: null,
  seller: SELLER,
  createdByName: 'Demo Front Desk',
};
export const CANCELLED_BILL: BillView = {
  ...BILL,
  bill: {
    ...BILL.bill,
    billNo: 'OPD/26-27/000209',
    status: 'cancelled',
    cancelledBy: 1,
    cancelledAt: AT,
    cancelReason: 'Billed twice',
    paidPaise: 0,
    balancePaise: 0,
  },
  payments: [],
  patient: ASHA,
};
const ADMITTED_AT = new Date('2026-12-20T18:40:00+05:30');
const STAY_ITEMS = [
  { ...item(1, 'service', 'Room, one day', 450_000), date: '2026-12-21' },
  { ...item(2, 'service', 'Nursing, one day', 150_000), date: '2026-12-21' },
  { ...item(3, 'service', 'Doctor visit, Dr Demo One', 70_000), date: '2026-12-22' },
  {
    ...item(4, 'linked_bill', 'Pharmacy bill PH/26-27/000131', 123_450),
    date: '2026-12-22',
  },
];
const DEPOSIT_PAYMENT: PaymentView['payment'] = {
  ...PAYMENT,
  id: 2,
  receiptNo: 'RCP/26-27/000198',
  mode: 'card',
  amountPaise: 500_000,
  reference: null,
  patientId: ASHA.id,
  billId: null,
  admissionId: 9,
  createdAt: ADMITTED_AT,
};
/** The final bill of a stay, less a deposit. */
export const STAY_BILL: BillView = {
  ...BILL,
  bill: {
    ...BILL.bill,
    billNo: 'IPD/26-27/000031',
    type: 'ipd',
    docTitle: 'Bill cum Receipt',
    patientId: ASHA.id,
    appointmentId: null,
    admissionId: 9,
    subtotalPaise: 793_450,
    discountPaise: 0,
    discountReason: null,
    taxablePaise: 793_450,
    roundOffPaise: 50,
    totalPaise: 793_500,
    paidPaise: 500_000,
    balancePaise: 293_500,
  },
  items: STAY_ITEMS,
  payments: [{ ...DEPOSIT_PAYMENT, correctedFrom: null }],
  patient: ASHA,
  tokenNo: null,
  followUp: null,
  ipNo: 'ADM/26-27/000031',
  stay: { admittedAt: ADMITTED_AT, dischargedAt: AT },
};
export const DEPOSIT: PaymentView = {
  payment: DEPOSIT_PAYMENT,
  patient: ASHA,
  seller: SELLER,
  billType: null,
  billNo: null,
  ipNo: STAY_BILL.ipNo,
};
export const RECEIPT: PaymentView = {
  payment: PAYMENT,
  patient: LONG_NAME,
  seller: SELLER,
  billType: BILL.bill.type,
  billNo: BILL.bill.billNo,
  ipNo: null,
};
