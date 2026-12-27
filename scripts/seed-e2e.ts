import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import type { Pool } from 'pg';
import type { Actor, Role } from '@/auth/permissions';
import { type Db, getDb } from '@/db/client';
import { isLocalDatabase } from '@/db/connection-string';
import {
  admissionCharges,
  admissions,
  clinicSettings,
  shareLinks,
  users,
} from '@/db/schema';
import { istDate } from '@/domain/dates';
import {
  cancelBill,
  createBill,
  type CreateBillInput,
  insertBill,
  recordPayment,
} from '@/services/bills';
import { createPatient } from '@/services/patients';
import { insertUser } from '@/services/users';
import {
  EXPIRED_TOKEN,
  type Project,
  PROJECTS,
  SEEDED_BILLS_FILE,
  type SeededBills,
  USERS,
} from '../tests/e2e/seed-data';
import {
  makeAdmission,
  makeAppointment,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makeService,
  makeSitting,
} from '../tests/helpers/fixtures';

const { DATABASE_URL, E2E_BILLS_FILE = SEEDED_BILLS_FILE } = process.env;
// The passwords are in the repo, so these users must never exist anywhere else.
if (DATABASE_URL && !isLocalDatabase(DATABASE_URL)) {
  throw new Error('seed-e2e: refused, DATABASE_URL is not on this computer');
}

const inDays = (days: number) => istDate(new Date(Date.now() + days * 86_400_000));

const db = await getDb();
try {
  if ((await db.$count(users)) > 0) {
    throw new Error('seed-e2e: refused, the database already has users');
  }
  const bills = await db.transaction(seed);
  // After the bills, which the staff make.
  if (process.env.E2E_STAFF_BILLING === 'off') {
    await db.update(clinicSettings).set({ staffBilling: false });
  }
  await mkdir(path.dirname(E2E_BILLS_FILE), { recursive: true });
  await writeFile(E2E_BILLS_FILE, JSON.stringify(bills, null, 2));
  console.log('seed-e2e: created');
} finally {
  const { $client } = db as unknown as { $client: Pool | PGlite };
  await ('end' in $client ? $client.end() : $client.close());
}

async function seed(tx: Db): Promise<Record<Project, SeededBills>> {
  // Unlike the names in clinic.config.ts, to show which of the two a screen uses.
  await tx.update(clinicSettings).set({
    clinicName: 'Example Clinic',
    pharmacyName: 'Example Pharmacy',
    address: '12 Example Road, Pune 411001',
    phone: '020 5550 0100',
    receiptFooter: 'Get well soon.',
    reviewUrl: 'https://example.com/review',
  });
  const staff = {
    owner: await makeStaff(tx, 'owner'),
    front_desk: await makeStaff(tx, 'front_desk'),
    pharmacy: await makeStaff(tx, 'pharmacy'),
    lab: await makeStaff(tx, 'lab'),
  };
  const catalog = await seedCatalog(tx, staff.owner);
  const doctor = await makeStaff(tx, 'doctor', catalog.doctorOne.id);
  const actors = { ...staff, doctor };
  const birth = { years: 34 };
  const asha = { name: 'Asha Example', sex: 'female', phone: '9800000001' } as const;
  const ravi = { name: 'Ravi Sample', sex: 'male', phone: '9800000002' } as const;
  await createPatient(tx, actors.front_desk, { ...asha, birth });
  await createPatient(tx, actors.front_desk, { ...ravi, birth });

  const bills = {} as Record<Project, SeededBills>;
  for (const project of PROJECTS) {
    bills[project] = await seedBills(tx, actors, catalog, project);
  }
  await tx.insert(shareLinks).values({
    billId: bills.chromium.partPaid,
    tokenHash: createHash('sha256').update(EXPIRED_TOKEN).digest('hex'),
    createdBy: actors.front_desk.id,
    expiresAt: new Date(Date.now() - 86_400_000),
  });
  return bills;
}

async function makeStaff(tx: Db, role: Role, doctorId?: number): Promise<Actor> {
  const { username, password, name } = USERS[role];
  const login = { username, password, role, doctorId, fullName: name };
  const id = await insertUser(tx, null, { ...login, mustChangePassword: false });
  return { id, role, name, doctorId };
}

type Catalog = Awaited<ReturnType<typeof seedCatalog>>;

async function seedCatalog(tx: Db, owner: Actor) {
  const doctorOne = await makeDoctor(tx, {
    name: 'Dr Test One',
    qualification: 'MBBS, MD',
    registrationNo: 'MMC 12345',
  });
  const doctorTwo = await makeDoctor(tx, {
    name: 'Dr Test Two',
    speciality: 'Paediatrics',
    followUpFeePaise: 0,
  });
  const sittings = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    const hours = { weekday, startTime: '10:00', endTime: '13:00' };
    await makeSitting(tx, { ...hours, doctorId: doctorOne.id, maxPatients: 3 });
    sittings.push(await makeSitting(tx, { ...hours, doctorId: doctorTwo.id }));
  }

  const PRICES = {
    opd: { Dressing: 500, Injection: 100, ECG: 300, Nebulisation: 150, Suturing: 800 },
    ipd: {
      'Room, one day': 1500,
      'Nursing, one day': 500,
      'Doctor visit': 700,
      'IV fluids': 250,
      Oxygen: 400,
    },
    lab: {
      'Complete blood count': 300,
      'Blood sugar, fasting': 80,
      'Thyroid profile': 550,
      'Lipid profile': 600,
      'Urine routine': 120,
    },
  };
  const serviceIds: Record<string, number> = {};
  for (const [dept, prices] of Object.entries(PRICES)) {
    for (const [name, rupees] of Object.entries(prices)) {
      const { id } = await makeService(tx, {
        name,
        dept: dept as keyof typeof PRICES,
        pricePaise: rupees * 100,
        isDoctorFee: name === 'Doctor visit',
      });
      serviceIds[name] = id;
    }
  }

  const createdBy = owner.id;
  const paracetamol = await makeMedicine(tx, { name: 'Paracetamol 500' });
  const soon = { batchNo: 'PCM-A', expiry: inDays(60), qtyOnHand: 40 };
  await makeBatch(tx, { createdBy, medicineId: paracetamol.id, ...soon });
  const later = { batchNo: 'PCM-B', qtyOnHand: 5000 };
  await makeBatch(tx, { createdBy, medicineId: paracetamol.id, ...later });

  const expired = await makeMedicine(tx, { name: 'Cetirizine 10' });
  await makeBatch(tx, { createdBy, medicineId: expired.id, expiry: '2025-01-31' });

  const syrup = { name: 'Cough syrup', unit: 'bottle', reorderLevel: 20 };
  const low = await makeMedicine(tx, syrup);
  await makeBatch(tx, { createdBy, medicineId: low.id, packSize: 1, qtyOnHand: 5 });

  const h1 = await makeMedicine(tx, { name: 'Azithromycin 500', scheduleH1: true });
  await makeBatch(tx, { createdBy, medicineId: h1.id, qtyOnHand: 500 });

  return { doctorOne, doctorTwo, sittings, serviceIds, paracetamolId: paracetamol.id };
}

async function seedBills(
  tx: Db,
  actors: Record<Role, Actor>,
  { doctorTwo, sittings, serviceIds, paracetamolId }: Catalog,
  project: Project
): Promise<SeededBills> {
  const { owner, front_desk: desk, pharmacy, lab } = actors;
  const patientOf = (name: string, phone?: string) =>
    createPatient(tx, desk, {
      name: `${name} ${project}`,
      phone,
      sex: 'male',
      birth: { years: 52 },
    });
  const bill = async (
    actor: Actor,
    input: Pick<CreateBillInput, 'type' | 'patientId' | 'lines'> &
      Partial<CreateBillInput>
  ) => {
    const defaults = { requestId: crypto.randomUUID(), discountPaise: 0, payments: [] };
    return (await createBill(tx, actor, { ...defaults, ...input })).billId;
  };

  const patient = await patientOf('Billing Sample', '9811111111');
  const doctorId = doctorTwo.id;
  const fee = { kind: 'consultation', doctorId, visitType: 'new' } as const;
  const dressing = { kind: 'service', serviceId: serviceIds.Dressing!, qty: 1 } as const;
  const opd = { type: 'opd' as const, patientId: patient.id, lines: [fee, dressing] };

  // Not today, so that today's tokens start at 1.
  const date = inDays(20);
  const visit = await makeAppointment(tx, {
    patientId: patient.id,
    doctorId,
    sittingId: sittings[new Date(date).getUTCDay()]!.id,
    date,
    createdBy: desk.id,
  });
  const partPaid = await bill(desk, {
    ...opd,
    appointmentId: visit.id,
    payments: [{ mode: 'cash', amountPaise: 40_000 }],
  });
  const paid = await bill(pharmacy, {
    type: 'pharmacy',
    patientId: patient.id,
    prescriberName: 'Dr A. Outside',
    lines: [{ kind: 'medicine', medicineId: paracetamolId, qty: 15 }],
    discountPaise: 1_000,
    discountReason: 'Regular patient',
    payments: [{ mode: 'upi', amountPaise: 14_000, reference: 'UPI 4417 2201' }],
  });
  const cancelled = await bill(desk, opd);
  await cancelBill(tx, owner, { billId: cancelled, reason: 'Wrong doctor chosen' });

  const inPatient = await patientOf('Admitted Sample');
  const admission = await makeAdmission(tx, {
    ipNo: `ADM/E2E/${project}`,
    patientId: inPatient.id,
    doctorId,
    createdBy: desk.id,
  });
  const deposit = await recordPayment(tx, desk, {
    requestId: crypto.randomUUID(),
    admissionId: admission.id,
    mode: 'card',
    amountPaise: 200_000,
  });
  const onIpdAccount = await bill(lab, {
    type: 'lab',
    patientId: inPatient.id,
    onIpdAccount: true,
    lines: [{ kind: 'lab_test', serviceId: serviceIds['Thyroid profile']! }],
  });

  await makeAdmission(tx, {
    ipNo: `ADM/E2E/ward/${project}`,
    patientId: (await patientOf('Ward Sample')).id,
    doctorId,
    createdBy: desk.id,
  });

  return {
    unpaid: await bill(desk, opd),
    forged: await bill(desk, opd),
    partPaid,
    paid,
    toCancel: await bill(desk, {
      ...opd,
      lines: [fee],
      payments: [{ mode: 'cash', amountPaise: 50_000 }],
    }),
    cancelled,
    onIpdAccount,
    refundDue: await seedRefundDue(
      tx,
      desk,
      doctorId,
      await patientOf('Discharged Sample')
    ),
    depositPayment: deposit.paymentId,
    roundStay: await seedRoundStay(tx, desk, doctorId, serviceIds, {
      ipNo: `ADM/E2E/round/${project}`,
      patientId: (await patientOf('Round Sample')).id,
    }),
    longStay: await seedLongStay(tx, desk, doctorId, serviceIds, {
      ipNo: `ADM/E2E/long/${project}`,
      patientId: (await patientOf('Long Stay Sample')).id,
    }),
  };
}

/** A stay whose charges of yesterday can be added again today. */
async function seedRoundStay(
  tx: Db,
  desk: Actor,
  doctorId: number,
  serviceIds: Record<string, number>,
  stay: { ipNo: string; patientId: number }
): Promise<number> {
  const admittedAt = new Date(Date.now() - 3 * 86_400_000);
  const createdBy = desk.id;
  const { id: admissionId } = await makeAdmission(tx, {
    ...stay,
    doctorId,
    createdBy,
    admittedAt,
  });
  const yesterday = {
    admissionId,
    qty: 1,
    gstRateBp: 0,
    chargedOn: inDays(-1),
    createdBy,
  };
  await tx.insert(admissionCharges).values([
    {
      ...yesterday,
      serviceId: serviceIds['Room, one day'],
      description: 'Room, one day',
      unitPricePaise: 150_000,
    },
    {
      ...yesterday,
      serviceId: serviceIds['Nursing, one day'],
      description: 'Nursing, one day',
      // Not the price of today, on purpose.
      unitPricePaise: 40_000,
    },
    {
      ...yesterday,
      serviceId: serviceIds['Doctor visit'],
      description: 'Doctor visit, Dr Test Two',
      unitPricePaise: 70_000,
      doctorId,
    },
  ]);
  return admissionId;
}

/** A discharged patient who paid Rs 5,000 of deposits for a stay of Rs 3,000. */
async function seedRefundDue(
  tx: Db,
  desk: Actor,
  doctorId: number,
  patient: { id: number; uhid: string }
): Promise<number> {
  const { id: admissionId } = await makeAdmission(tx, {
    ipNo: `ADM/E2E/${patient.uhid}`,
    patientId: patient.id,
    doctorId,
    createdBy: desk.id,
  });
  await recordPayment(tx, desk, {
    requestId: crypto.randomUUID(),
    admissionId,
    mode: 'upi',
    amountPaise: 500_000,
  });
  const { billId } = await insertBill(tx, desk, {
    requestId: crypto.randomUUID(),
    type: 'ipd',
    patientId: patient.id,
    doctorId,
    admissionId,
    lines: [
      {
        kind: 'service',
        description: 'Room, one day',
        qty: 2,
        unitPricePaise: 150_000,
        grossPaise: 300_000,
        gstRateBp: 0,
      },
    ],
    discountPaise: 0,
    payments: [],
  });
  await tx
    .update(admissions)
    .set({ status: 'discharged', dischargedAt: new Date(), finalBillId: billId })
    .where(eq(admissions.id, admissionId));
  return billId;
}

/** A stay of five days with 25 charges, whose interim bill fills more than one sheet. */
async function seedLongStay(
  tx: Db,
  desk: Actor,
  doctorId: number,
  serviceIds: Record<string, number>,
  stay: { ipNo: string; patientId: number }
): Promise<number> {
  const createdBy = desk.id;
  const { id: admissionId } = await makeAdmission(tx, {
    ...stay,
    doctorId,
    createdBy,
    admittedAt: new Date(Date.now() - 5 * 86_400_000),
  });
  const daily = [
    ['Room, one day', 150_000],
    ['Nursing, one day', 50_000],
    ['Doctor visit', 70_000],
    ['IV fluids', 25_000],
    ['Oxygen', 40_000],
  ] as const;
  await tx.insert(admissionCharges).values(
    [-5, -4, -3, -2, -1].flatMap((day) =>
      daily.map(([service, unitPricePaise]) => ({
        admissionId,
        serviceId: serviceIds[service],
        description: service,
        qty: 1,
        unitPricePaise,
        gstRateBp: 0,
        chargedOn: inDays(day),
        createdBy,
      }))
    )
  );
  return admissionId;
}
