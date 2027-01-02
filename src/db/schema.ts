import { sql, type SQL } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { TakeHomeMedicine, Vitals } from '@/domain/summary';
import type { Seller } from '@/services/bills/views';

export const role = pgEnum('role', ['owner', 'front_desk', 'pharmacy', 'lab', 'doctor']);
export const sex = pgEnum('sex', ['male', 'female', 'other']);
export const billType = pgEnum('bill_type', ['opd', 'ipd', 'pharmacy', 'lab']);
export const billStatus = pgEnum('bill_status', ['issued', 'cancelled']);
export const itemKind = pgEnum('item_kind', [
  'consultation',
  'service',
  'lab_test',
  'medicine',
  'custom',
  'linked_bill',
]);
export const paymentKind = pgEnum('payment_kind', ['payment', 'refund']);
export const paymentMode = pgEnum('payment_mode', ['cash', 'upi', 'card', 'bank']);
export const appointmentStatus = pgEnum('appointment_status', ['booked', 'cancelled']);
export const visitType = pgEnum('visit_type', ['new', 'follow_up']);
export const admissionStatus = pgEnum('admission_status', ['admitted', 'discharged']);
export const serviceDept = pgEnum('service_dept', ['opd', 'ipd', 'lab']);
export const labStatus = pgEnum('lab_status', [
  'sample_pending',
  'sample_taken',
  'report_ready',
]);
export const stockKind = pgEnum('stock_kind', [
  'stock_in',
  'sale',
  'sale_cancel',
  'adjust',
]);

export const photoKind = pgEnum('photo_kind', ['supplier_bill', 'prescription']);
export const dischargeType = pgEnum('discharge_type', [
  'routine',
  'lama',
  'dopr',
  'referred',
]);

export const patientUhidSeq = pgSequence('patient_uhid_seq');

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity();
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
/** Raw bytes: node-postgres gives a Buffer, PGlite a Uint8Array. */
const bytea = customType<{ data: Buffer; driverData: Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (value) => Buffer.from(value),
});
const paise = (name: string) => bigint(name, { mode: 'number' }).notNull();
const isActive = () => boolean('is_active').notNull().default(true);
const createdAt = () => timestamptz('created_at').notNull().defaultNow();
const createdBy = () =>
  integer('created_by')
    .notNull()
    .references(() => users.id);

/** One `<table>_<column>_check` per money column that may not go below zero. */
const notNegative = (table: string, columns: Record<string, AnyPgColumn>) =>
  Object.entries(columns).map(([name, column]) =>
    check(`${table}_${name}_check`, sql`${column} >= 0`)
  );
const rule = (name: string, condition: SQL) => check(`${name}_check`, condition);

// Settings and staff

export const clinicSettings = pgTable(
  'clinic_settings',
  {
    id: integer('id').primaryKey().default(1),
    clinicName: text('clinic_name').notNull(),
    address: text('address').notNull(),
    phone: text('phone').notNull(),
    clinicGstin: text('clinic_gstin'),
    registrationNo: text('registration_no'),
    pharmacyName: text('pharmacy_name').notNull(),
    pharmacyGstin: text('pharmacy_gstin'),
    drugLicenceNo: text('drug_licence_no'),
    uhidPrefix: text('uhid_prefix').notNull(),
    receiptFooter: text('receipt_footer').notNull(),
    ipdMedicinesExempt: boolean('ipd_medicines_exempt').notNull().default(true),
    /** Off: only the owner makes bills and takes payments in OPD, pharmacy and lab. */
    staffBilling: boolean('staff_billing').notNull().default(true),
    reviewUrl: text('review_url'),
    /** These two are null while the built-in text is used. */
    welcomeMessage: text('welcome_message'),
    reviewMessage: text('review_message'),
    /** What a new discharge summary starts with. */
    summaryDiagnosisText: text('summary_diagnosis_text'),
    summaryTreatmentText: text('summary_treatment_text'),
    summaryFollowUpText: text('summary_follow_up_text'),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [check('clinic_settings_single_row', sql`${t.id} = 1`)]
);

export const users = pgTable('users', {
  id: id(),
  /** Stored lower-case. */
  username: text('username').notNull().unique(),
  fullName: text('full_name').notNull(),
  role: role('role').notNull(),
  /**
   * Whom this login signs for, sometimes also for an owner. Removing its access empties it,
   * so a doctor whose access was given back has none until the owner chooses one.
   */
  doctorId: integer('doctor_id')
    .unique()
    .references(() => doctors.id),
  passwordHash: text('password_hash').notNull(),
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  isActive: isActive(),
  createdAt: createdAt(),
  lastLoginAt: timestamptz('last_login_at'),
});

export const sessions = pgTable('sessions', {
  /** SHA-256 hex of the cookie value; the value itself is never stored. */
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
  expiresAt: timestamptz('expires_at').notNull(),
  ip: text('ip').notNull(),
  userAgent: text('user_agent').notNull(),
});

export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: id(),
    username: text('username').notNull(),
    ip: text('ip').notNull(),
    /** SHA-256 hex of the device cookie; the value itself is never stored. */
    deviceHash: text('device_hash'),
    succeeded: boolean('succeeded').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_username_created_at_idx').on(t.username, t.createdAt),
    index('login_attempts_ip_created_at_idx').on(t.ip, t.createdAt),
  ]
);

export const auditLog = pgTable('audit_log', {
  id: id(),
  at: timestamptz('at').notNull().defaultNow(),
  userId: integer('user_id').references(() => users.id),
  /** Set when an assistant did it for that person. */
  assistantLinkId: integer('assistant_link_id').references(
    (): AnyPgColumn => assistantLinks.id
  ),
  action: text('action').notNull(),
  entity: text('entity'),
  entityId: integer('entity_id'),
  /** Ids and amounts only, never names or passwords. */
  detail: jsonb('detail').$type<object>().notNull(),
});

// Doctors

export const doctors = pgTable(
  'doctors',
  {
    id: id(),
    name: text('name').notNull(),
    speciality: text('speciality').notNull(),
    qualification: text('qualification'),
    registrationNo: text('registration_no'),
    newFeePaise: paise('new_fee_paise'),
    followUpFeePaise: paise('follow_up_fee_paise').default(0),
    followUpDays: integer('follow_up_days').notNull().default(7),
    /** Doctor's share in basis points: 7000 is 70%. */
    shareBp: integer('share_bp').notNull().default(0),
    isActive: isActive(),
    sortOrder: integer('sort_order').notNull(),
  },
  (t) => [
    ...notNegative('doctors', {
      new_fee_paise: t.newFeePaise,
      follow_up_fee_paise: t.followUpFeePaise,
    }),
    rule('doctors_share_bp', sql`${t.shareBp} between 0 and 10000`),
  ]
);

export const doctorSittings = pgTable(
  'doctor_sittings',
  {
    id: id(),
    doctorId: integer('doctor_id')
      .notNull()
      .references(() => doctors.id),
    /** 0 is Sunday. */
    weekday: integer('weekday').notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
    maxPatients: integer('max_patients').notNull(),
    isActive: isActive(),
  },
  (t) => [
    rule('doctor_sittings_weekday', sql`${t.weekday} between 0 and 6`),
    rule('doctor_sittings_time', sql`${t.endTime} > ${t.startTime}`),
    rule('doctor_sittings_max_patients', sql`${t.maxPatients} > 0`),
  ]
);

export const doctorLeaves = pgTable(
  'doctor_leaves',
  {
    id: id(),
    doctorId: integer('doctor_id')
      .notNull()
      .references(() => doctors.id),
    date: date('date').notNull(),
    reason: text('reason'),
    createdBy: createdBy(),
  },
  (t) => [unique('doctor_leaves_doctor_date_unique').on(t.doctorId, t.date)]
);

// Patients and visits

export const patients = pgTable(
  'patients',
  {
    id: id(),
    uhid: text('uhid').notNull().unique(),
    name: text('name').notNull(),
    sex: sex('sex').notNull(),
    dob: date('dob').notNull(),
    dobEstimated: boolean('dob_estimated').notNull(),
    phone: text('phone'),
    address: text('address'),
    guardianName: text('guardian_name'),
    welcomedAt: timestamptz('welcomed_at'),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('patients_phone_idx').on(t.phone),
    index('patients_name_lower_idx').on(sql`lower(${t.name})`),
  ]
);

export const appointments = pgTable(
  'appointments',
  {
    id: id(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id),
    doctorId: integer('doctor_id')
      .notNull()
      .references(() => doctors.id),
    sittingId: integer('sitting_id')
      .notNull()
      .references(() => doctorSittings.id),
    date: date('date').notNull(),
    tokenNo: integer('token_no').notNull(),
    visitType: visitType('visit_type').notNull(),
    status: appointmentStatus('status').notNull(),
    billId: integer('bill_id').references((): AnyPgColumn => bills.id),
    reviewAskedAt: timestamptz('review_asked_at'),
    /** Set when an assistant booked or moved it. */
    assistantLinkId: integer('assistant_link_id').references(
      (): AnyPgColumn => assistantLinks.id
    ),
    createdBy: createdBy(),
    createdAt: createdAt(),
    cancelledBy: integer('cancelled_by').references(() => users.id),
    cancelledAt: timestamptz('cancelled_at'),
    cancelReason: text('cancel_reason'),
  },
  (t) => [
    unique('appointments_token_unique').on(t.sittingId, t.date, t.tokenNo),
    uniqueIndex('appointments_one_booking_per_patient')
      .on(t.sittingId, t.date, t.patientId)
      .where(sql`${t.status} = 'booked'`),
    index('appointments_date_doctor_idx').on(t.date, t.doctorId),
  ]
);

export const numberSeries = pgTable(
  'number_series',
  {
    series: text('series').notNull(),
    fy: text('fy').notNull(),
    lastNo: integer('last_no').notNull(),
  },
  (t) => [primaryKey({ columns: [t.series, t.fy] })]
);

// Price list and pharmacy stock

export const services = pgTable(
  'services',
  {
    id: id(),
    name: text('name').notNull(),
    dept: serviceDept('dept').notNull(),
    pricePaise: paise('price_paise'),
    gstRateBp: integer('gst_rate_bp').notNull().default(0),
    sac: text('sac'),
    isDoctorFee: boolean('is_doctor_fee').notNull().default(false),
    isActive: isActive(),
  },
  (t) => notNegative('services', { price_paise: t.pricePaise })
);

export const medicines = pgTable('medicines', {
  id: id(),
  name: text('name').notNull(),
  manufacturer: text('manufacturer'),
  hsn: text('hsn').notNull().default('3004'),
  gstRateBp: integer('gst_rate_bp').notNull().default(500),
  scheduleH1: boolean('schedule_h1').notNull().default(false),
  unit: text('unit').notNull().default('tablet'),
  reorderLevel: integer('reorder_level').notNull().default(0),
  isActive: isActive(),
});

export const medicineBatches = pgTable(
  'medicine_batches',
  {
    id: id(),
    medicineId: integer('medicine_id')
      .notNull()
      .references(() => medicines.id),
    batchNo: text('batch_no').notNull(),
    /** First day of the printed month; null when nobody has typed it. */
    mfgDate: date('mfg_date'),
    /** Last day of the printed expiry month. */
    expiry: date('expiry').notNull(),
    packSize: integer('pack_size').notNull(),
    packMrpPaise: paise('pack_mrp_paise'),
    /** In units (tablets), not packs. */
    qtyOnHand: integer('qty_on_hand').notNull(),
    supplier: text('supplier'),
    receivedOn: date('received_on').notNull(),
    createdBy: createdBy(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('medicine_batches_medicine_batch_unique').on(t.medicineId, t.batchNo),
    rule(
      'medicine_batches_mfg_date',
      sql`${t.mfgDate} is null or ${t.mfgDate} <= ${t.expiry}`
    ),
    rule('medicine_batches_pack_size', sql`${t.packSize} > 0`),
    rule('medicine_batches_pack_mrp_paise', sql`${t.packMrpPaise} > 0`),
    rule('medicine_batches_qty_on_hand', sql`${t.qtyOnHand} >= 0`),
  ]
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: id(),
    batchId: integer('batch_id')
      .notNull()
      .references(() => medicineBatches.id),
    kind: stockKind('kind').notNull(),
    qtyDelta: integer('qty_delta').notNull(),
    billId: integer('bill_id').references(() => bills.id),
    reason: text('reason'),
    /** Of the delivery form. All rows of one delivery share it. */
    requestId: uuid('request_id'),
    createdBy: createdBy(),
    createdAt: createdAt(),
  },
  (t) => [index('stock_movements_request_idx').on(t.requestId)]
);

// Admissions

export const admissions = pgTable(
  'admissions',
  {
    id: id(),
    ipNo: text('ip_no').notNull().unique(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id),
    doctorId: integer('doctor_id')
      .notNull()
      .references(() => doctors.id),
    room: text('room'),
    attendantName: text('attendant_name'),
    attendantPhone: text('attendant_phone'),
    notes: text('notes'),
    status: admissionStatus('status').notNull(),
    admittedAt: timestamptz('admitted_at').notNull().defaultNow(),
    dischargedAt: timestamptz('discharged_at'),
    finalBillId: integer('final_bill_id').references((): AnyPgColumn => bills.id),
    createdBy: createdBy(),
  },
  (t) => [
    uniqueIndex('admissions_one_open_per_patient')
      .on(t.patientId)
      .where(sql`${t.status} = 'admitted'`),
  ]
);

export const admissionCharges = pgTable(
  'admission_charges',
  {
    id: id(),
    admissionId: integer('admission_id')
      .notNull()
      .references(() => admissions.id),
    serviceId: integer('service_id').references(() => services.id),
    description: text('description').notNull(),
    qty: integer('qty').notNull(),
    unitPricePaise: paise('unit_price_paise'),
    gstRateBp: integer('gst_rate_bp').notNull(),
    doctorId: integer('doctor_id').references(() => doctors.id),
    chargedOn: date('charged_on').notNull(),
    createdBy: createdBy(),
    createdAt: createdAt(),
    removedBy: integer('removed_by').references(() => users.id),
    removedAt: timestamptz('removed_at'),
    removeReason: text('remove_reason'),
  },
  (t) => [
    rule('admission_charges_qty', sql`${t.qty} > 0`),
    ...notNegative('admission_charges', { unit_price_paise: t.unitPricePaise }),
  ]
);

/** What a payout split can name, such as the surgeon. The first three come with a migration. */
export const payoutHeads = pgTable(
  'payout_heads',
  {
    id: id(),
    name: text('name').notNull(),
    picksDoctor: boolean('picks_doctor').notNull().default(false),
    isActive: isActive(),
  },
  (t) => [uniqueIndex('payout_heads_name').on(sql`lower(${t.name})`)]
);

/**
 * How the money of a stay is shared out, for the screens only: no paper, link or report may
 * read it. All rows of a stay are saved together, so each says who saved the split and when.
 */
export const payoutSplitRows = pgTable(
  'payout_split_rows',
  {
    id: id(),
    admissionId: integer('admission_id')
      .notNull()
      .references(() => admissions.id),
    headId: integer('head_id')
      .notNull()
      .references(() => payoutHeads.id),
    doctorId: integer('doctor_id').references(() => doctors.id),
    amountPaise: paise('amount_paise'),
    createdBy: createdBy(),
    createdAt: createdAt(),
  },
  (t) => [
    rule('payout_split_rows_amount', sql`${t.amountPaise} > 0`),
    index('payout_split_rows_admission_idx').on(t.admissionId),
  ]
);

/** The highest version is the one in use. A signed one is never changed again. */
export const dischargeSummaries = pgTable(
  'discharge_summaries',
  {
    id: id(),
    admissionId: integer('admission_id')
      .notNull()
      .references(() => admissions.id),
    version: integer('version').notNull(),
    /** Goes up with every save, so that two people cannot undo each other's. */
    revision: integer('revision').notNull().default(1),
    dischargeDate: date('discharge_date'),
    /** Null in a draft, and in what was signed before there was one. */
    dischargeType: dischargeType('discharge_type'),
    vitals: jsonb('vitals').$type<Vitals>().notNull(),
    diagnosis: text('diagnosis').notNull(),
    treatment: text('treatment').notNull(),
    medicines: jsonb('medicines').$type<TakeHomeMedicine[]>().notNull(),
    followUp: text('follow_up').notNull(),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedBy: integer('updated_by')
      .notNull()
      .references(() => users.id),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    signedBy: integer('signed_by').references(() => users.id),
    signedAt: timestamptz('signed_at'),
    /** As they were when it was signed, whatever the list of doctors says later. */
    signerName: text('signer_name'),
    signerQualification: text('signer_qualification'),
    signerRegistrationNo: text('signer_registration_no'),
    /**
     * What else the paper says that can change later, also as it was then. Null in a draft,
     * and in a version signed before these columns were there.
     */
    patientName: text('patient_name'),
    patientSex: sex('patient_sex'),
    patientDob: date('patient_dob'),
    /** The doctor of the stay, who need not be the signer. */
    doctorName: text('doctor_name'),
    doctorQualification: text('doctor_qualification'),
    /** The clinic, for the head and the foot of the paper. */
    seller: jsonb('seller').$type<Seller>(),
  },
  (t) => [
    unique('discharge_summaries_admission_version_unique').on(t.admissionId, t.version),
    rule('discharge_summaries_version', sql`${t.version} > 0`),
    rule(
      'discharge_summaries_signed',
      sql`num_nulls(${t.signedAt}, ${t.signedBy}, ${t.signerName}) in (0, 3)`
    ),
  ]
);

// Bills and money

export const bills = pgTable(
  'bills',
  {
    id: id(),
    billNo: text('bill_no').notNull().unique(),
    /** Sent by the form; a repeat returns the first bill instead of a second one. */
    requestId: uuid('request_id').notNull().unique(),
    type: billType('type').notNull(),
    status: billStatus('status').notNull(),
    docTitle: text('doc_title').notNull(),
    sellerGstin: text('seller_gstin'),
    taxed: boolean('taxed').notNull(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id),
    doctorId: integer('doctor_id').references(() => doctors.id),
    prescriberName: text('prescriber_name'),
    appointmentId: integer('appointment_id').references(() => appointments.id),
    admissionId: integer('admission_id').references(() => admissions.id),
    onIpdAccount: boolean('on_ipd_account').notNull().default(false),
    settledInBillId: integer('settled_in_bill_id').references(
      (): AnyPgColumn => bills.id
    ),
    labStatus: labStatus('lab_status'),
    subtotalPaise: paise('subtotal_paise'),
    discountPaise: paise('discount_paise'),
    discountReason: text('discount_reason'),
    taxablePaise: paise('taxable_paise'),
    taxPaise: paise('tax_paise'),
    /** Signed. */
    roundOffPaise: paise('round_off_paise'),
    totalPaise: paise('total_paise'),
    /** Payments minus refunds, updated in the same transaction as each payment. */
    paidPaise: paise('paid_paise').default(0),
    createdBy: createdBy(),
    createdAt: createdAt(),
    cancelledBy: integer('cancelled_by').references(() => users.id),
    cancelledAt: timestamptz('cancelled_at'),
    cancelReason: text('cancel_reason'),
  },
  (t) => [
    index('bills_patient_created_at_idx').on(t.patientId, t.createdAt),
    index('bills_type_created_at_idx').on(t.type, t.createdAt),
    index('bills_admission_idx').on(t.admissionId),
    ...notNegative('bills', {
      subtotal_paise: t.subtotalPaise,
      discount_paise: t.discountPaise,
      taxable_paise: t.taxablePaise,
      tax_paise: t.taxPaise,
      total_paise: t.totalPaise,
      paid_paise: t.paidPaise,
    }),
  ]
);

export const billItems = pgTable(
  'bill_items',
  {
    id: id(),
    billId: integer('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'cascade' }),
    lineNo: integer('line_no').notNull(),
    kind: itemKind('kind').notNull(),
    description: text('description').notNull(),
    qty: integer('qty').notNull(),
    unitPricePaise: paise('unit_price_paise'),
    grossPaise: paise('gross_paise'),
    discountPaise: paise('discount_paise'),
    amountPaise: paise('amount_paise'),
    gstRateBp: integer('gst_rate_bp').notNull(),
    taxablePaise: paise('taxable_paise'),
    taxPaise: paise('tax_paise'),
    hsnSac: text('hsn_sac'),
    serviceId: integer('service_id').references(() => services.id),
    medicineId: integer('medicine_id').references(() => medicines.id),
    batchId: integer('batch_id').references(() => medicineBatches.id),
    batchNo: text('batch_no'),
    expiry: date('expiry'),
    manufacturer: text('manufacturer'),
    /** Whether the medicine was Schedule H1 when it was sold. */
    scheduleH1: boolean('schedule_h1').notNull().default(false),
    doctorId: integer('doctor_id').references(() => doctors.id),
    /** The doctor's share when the bill was made. */
    shareBp: integer('share_bp'),
    linkedBillId: integer('linked_bill_id').references(() => bills.id),
    /** When the line was added, for one that came after the bill was made. */
    addedAt: timestamptz('added_at'),
    /** Of the form that added it. All lines of one addition share it. */
    requestId: uuid('request_id'),
  },
  (t) => [
    index('bill_items_bill_idx').on(t.billId),
    index('bill_items_request_idx').on(t.requestId),
    ...notNegative('bill_items', {
      unit_price_paise: t.unitPricePaise,
      gross_paise: t.grossPaise,
      discount_paise: t.discountPaise,
      amount_paise: t.amountPaise,
      taxable_paise: t.taxablePaise,
      tax_paise: t.taxPaise,
    }),
  ]
);

/** A deposit is a payment with `admission_id` set and `bill_id` null. */
export const payments = pgTable(
  'payments',
  {
    id: id(),
    receiptNo: text('receipt_no').notNull().unique(),
    requestId: uuid('request_id').notNull().unique(),
    kind: paymentKind('kind').notNull(),
    mode: paymentMode('mode').notNull(),
    amountPaise: paise('amount_paise'),
    reference: text('reference'),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id),
    billId: integer('bill_id').references(() => bills.id),
    admissionId: integer('admission_id').references(() => admissions.id),
    reason: text('reason'),
    receivedBy: integer('received_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    rule('payments_amount_paise', sql`${t.amountPaise} > 0`),
    rule('payments_target', sql`${t.billId} is not null or ${t.admissionId} is not null`),
    index('payments_bill_idx').on(t.billId),
    index('payments_admission_idx').on(t.admissionId),
    index('payments_created_at_idx').on(t.createdAt),
  ]
);

export const shareLinks = pgTable('share_links', {
  id: id(),
  billId: integer('bill_id')
    .notNull()
    .references(() => bills.id),
  /** SHA-256 of the token in the link; the token itself is never stored. */
  tokenHash: text('token_hash').notNull().unique(),
  createdBy: createdBy(),
  createdAt: createdAt(),
  expiresAt: timestamptz('expires_at').notNull(),
});

// Assistant links

export const assistantLinks = pgTable(
  'assistant_links',
  {
    id: id(),
    /** SHA-256 hex of the token in the link; the token itself is never stored. */
    tokenHash: text('token_hash').notNull().unique(),
    /** The staff member it acts as. */
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    /** The name the owner gave it, shown in the log. */
    label: text('label').notNull(),
    createdBy: createdBy(),
    createdAt: createdAt(),
    lastUsedAt: timestamptz('last_used_at'),
    revokedAt: timestamptz('revoked_at'),
    revokedBy: integer('revoked_by').references(() => users.id),
    /** Start and number of the requests in the present ten minutes. */
    windowStart: timestamptz('window_start'),
    windowCount: integer('window_count').notNull().default(0),
    /** Since when it also answers questions and changes visits. Null: it does not. */
    extendedAt: timestamptz('extended_at'),
    extendedBy: integer('extended_by').references(() => users.id),
    /** Start of the present 24 hours, and how many names of patients it showed in them. */
    namesStart: timestamptz('names_start'),
    namesCount: integer('names_count'),
  },
  (t) => [index('assistant_links_user_idx').on(t.userId)]
);

export const assistantDrafts = pgTable(
  'assistant_drafts',
  {
    /** From `prepare`; `save` takes it. Also the request id of its delivery. */
    id: uuid('id').primaryKey(),
    linkId: integer('link_id')
      .notNull()
      .references(() => assistantLinks.id),
    /** `{ supplier, changes }` as checked. Null once saved or expired. */
    content: jsonb('content').$type<object>(),
    items: integer('items').notNull(),
    patients: integer('patients').notNull(),
    /** Patient numbers that look like one of its new patients. */
    lookAlikes: jsonb('look_alikes').$type<string[]>().notNull(),
    /** `{ text, structured }` of what was saved: ids and numbers, no names of patients. */
    result: jsonb('result').$type<object>(),
    createdAt: createdAt(),
    expiresAt: timestamptz('expires_at').notNull(),
    savedAt: timestamptz('saved_at'),
  },
  (t) => [index('assistant_drafts_link_created_at_idx').on(t.linkId, t.createdAt)]
);

/** A supplier's bill or a prescription, nothing else. */
export const photos = pgTable(
  'photos',
  {
    /** Random; the upload answers it. */
    id: uuid('id').primaryKey(),
    /** Null for one added on the patient's page. */
    linkId: integer('link_id').references(() => assistantLinks.id),
    /** Who added it, or the person the link acts as. */
    createdBy: createdBy(),
    createdAt: createdAt(),
    /** WebP. Empty in an upload that expired. Only `readPhoto` selects it. */
    content: bytea('content').notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    /** Of an upload that nothing was saved with; null once kept. */
    expiresAt: timestamptz('expires_at'),
    /**
     * The draft that names it, or the request of the patient's page. Groups the pages of
     * one prescription.
     */
    draftId: uuid('draft_id'),
    /** Null until kept. */
    kind: photoKind('kind'),
    /** The `request_id` of the stock movements it came with. */
    deliveryId: uuid('delivery_id'),
    patientId: integer('patient_id').references(() => patients.id),
    /** Its place among the photos it was kept with, from 1. */
    page: integer('page'),
    /** The date on a prescription. */
    writtenOn: date('written_on'),
  },
  (t) => [
    index('photos_delivery_idx').on(t.deliveryId),
    index('photos_patient_idx').on(t.patientId),
    index('photos_link_created_at_idx').on(t.linkId, t.createdAt),
    rule(
      'photos_kept',
      // A check also passes when it comes out as null, which it would without a kind.
      sql`((${t.kind} is null and ${t.expiresAt} is not null and ${t.linkId} is not null
        and ${t.deliveryId} is null and ${t.patientId} is null)
      or (${t.kind} = 'supplier_bill' and ${t.expiresAt} is null
        and ${t.deliveryId} is not null and ${t.patientId} is null)
      or (${t.kind} = 'prescription' and ${t.expiresAt} is null
        and ${t.patientId} is not null and ${t.writtenOn} is not null and ${t.deliveryId} is null)) is true`
    ),
  ]
);
