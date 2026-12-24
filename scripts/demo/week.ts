import { randomUUID } from 'node:crypto';
import type { Actor, Role } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { clinicSettings } from '@/db/schema';
import { istDate, istDayRange } from '@/domain/dates';
import { DEMO_USERNAMES } from '@/domain/demo';
import {
  addCharge,
  admitPatient,
  dischargeAndBill,
  getAdmission,
} from '@/services/admissions';
import {
  bookVisit,
  cancelAppointment,
  followUpWindows,
  setDoctorAway,
} from '@/services/appointments';
import {
  cancelBill,
  createBill,
  type CreateBillInput,
  getBill,
  recordPayment,
} from '@/services/bills';
import { createService, type ServiceDept } from '@/services/catalog';
import { addSittings, createDoctor, getDoctor } from '@/services/doctors';
import { setLabStatus } from '@/services/lab';
import { createPatient, type Patient } from '@/services/patients';
import { getSettings } from '@/services/settings';
import {
  adjustStock,
  type DeliveryRow,
  getMedicine,
  receiveStock,
  saveMedicine,
} from '@/services/stock';
import { insertUser } from '@/services/users';
import {
  type DemoDoctor,
  type DemoPerson,
  DOCTORS,
  LAB_ORDERS,
  MEDICINES,
  PEOPLE,
  PRESCRIPTIONS,
  PRICES,
  STAYS,
} from './catalog';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PAST_DAYS = 7;
/** Years of age. */
const CHILD_UNTIL = 13;

/**
 * `resetDemo` knows the public demo by these. After a change here it refuses to erase what
 * the older version made, until that database is emptied by hand.
 */
export const STAFF = {
  owner: { username: DEMO_USERNAMES.owner, fullName: 'Omkar Example' },
  front_desk: { username: DEMO_USERNAMES.front_desk, fullName: 'Meera Example' },
  pharmacy: { username: DEMO_USERNAMES.pharmacy, fullName: 'Farah Example' },
  lab: { username: DEMO_USERNAMES.lab, fullName: 'Lalit Example' },
} as const satisfies Record<Role, { username: string; fullName: string }>;

/** What becomes of a visit. `later` leaves the fee to be collected. */
type Outcome =
  'paid' | 'part paid' | 'not paid' | 'extras' | 'discount' | 'cancelled' | 'later';
const PAST: Outcome[][] = [
  ['paid', 'paid', 'extras', 'paid', 'part paid', 'paid'],
  ['paid', 'discount', 'paid', 'not paid', 'paid', 'extras', 'paid'],
  ['extras', 'paid', 'cancelled', 'paid', 'paid', 'part paid'],
];
const TODAY: Outcome[] = [
  'paid',
  'extras',
  'later',
  'paid',
  'part paid',
  'cancelled',
  'paid',
  'later',
  'paid',
  'later',
];
const MODES = ['cash', 'upi', 'cash', 'upi', 'card'] as const;
const EXTRAS = Object.keys(PRICES.opd);
const LAB_TODAY = ['report_ready', 'sample_taken', 'sample_pending'] as const;
type LabStatus = (typeof LAB_TODAY)[number];

/** Sets the time that the services and the database see. */
export type Clock = { set(at: Date): void };

/**
 * Opens a clinic 40 days ago and works its last seven days and today up to `now`, one
 * visit, sale and test after the other, through the services that the screens use.
 */
export async function playWeek(
  db: Db,
  clock: Clock,
  { now, passwords }: { now: Date; passwords: Record<Role, string> }
): Promise<void> {
  const today = istDate(now);
  const dayBefore = (days: number) =>
    new Date(istDayRange(today).start.getTime() - days * DAY);

  clock.set(new Date(dayBefore(40).getTime() + 10 * HOUR));
  const clinic = await openClinic(db, passwords, today);
  const { staff, services, medicines } = clinic;
  const { owner, front_desk: desk, pharmacy, lab } = staff;

  /** Goes round a list. */
  const turns = new Map<readonly unknown[], number>();
  function next<T>(list: readonly T[]): T {
    const turn = turns.get(list) ?? 0;
    turns.set(list, turn + 1);
    return list[turn % list.length]!;
  }

  let clockAt = 0;
  let step = 0;
  /** Spreads the coming `count` things over a stretch of time. */
  function spread(from: number, to: number, count: number) {
    clockAt = from;
    step = (to - from) / count;
    clock.set(new Date(clockAt));
  }
  function tick() {
    clockAt += step;
    clock.set(new Date(clockAt));
  }

  const registered = new Map<DemoPerson, Patient>();
  /** By person, the number of the last visit: whoever came longest ago is next. */
  const lastSeen = new Map<DemoPerson, number>();
  let visitCount = 0;
  const seenToday = new Set<DemoPerson>();

  async function register(person: DemoPerson): Promise<Patient> {
    const known = registered.get(person);
    if (known) return known;
    const { name, sex, years, months } = person;
    const number = registered.size + 1;
    const patient = await createPatient(db, desk, {
      name,
      sex,
      birth: { years, months },
      // Some people have no phone, as in life.
      phone: number % 7 === 0 ? null : `90000000${String(number).padStart(2, '0')}`,
    });
    registered.set(person, patient);
    return patient;
  }

  function nextPerson({ sees }: DemoDoctor): DemoPerson {
    const candidates = PEOPLE.filter(
      (person) =>
        !seenToday.has(person) &&
        !STAYS.some((stay) => stay.person === person.name) &&
        (sees === 'children') === person.years < CHILD_UNTIL &&
        (sees !== 'women' || person.sex === 'female')
    );
    const seenAt = (person: DemoPerson) => lastSeen.get(person) ?? 0;
    // Every third visit is by someone who was here before.
    const wantsKnown = ++visitCount % 3 === 0;
    const known = candidates.filter((person) => lastSeen.has(person));
    const from = wantsKnown && known.length > 0 ? known : candidates;
    const person = from.reduce((a, b) => (seenAt(b) < seenAt(a) ? b : a));
    lastSeen.set(person, visitCount);
    seenToday.add(person);
    return person;
  }

  async function pay(actor: Actor, billId: number, part: 'all' | 'half' = 'all') {
    const { bill } = await getBill(db, actor, billId);
    // Half of it in fifties, the way people pay.
    const amountPaise =
      part === 'all'
        ? bill.balancePaise
        : Math.ceil(bill.balancePaise / 2 / 50_00) * 50_00;
    if (amountPaise === 0) return;
    const requestId = randomUUID();
    await recordPayment(db, actor, { requestId, billId, mode: next(MODES), amountPaise });
  }

  const unpaid: number[] = [];

  async function visit(date: string, doctor: DemoDoctor, outcome: Outcome) {
    const person = nextPerson(doctor);
    const patient = await register(person);
    const { id: doctorId, sittings } = clinic.doctorOf(doctor.name);
    const sitting = sittings.find(({ weekday }) => weekday === weekdayOf(date))!;
    const windows = await followUpWindows(db, desk, { patientId: patient.id });
    const isFollowUp = windows.some(
      (w) => w.doctorId === doctorId && w.firstDay <= date && date <= w.lastDay
    );
    const withFee = outcome !== 'later' && outcome !== 'cancelled';
    const serviceId = services.opd[next(EXTRAS)]!;
    const { appointmentId, billId } = await bookVisit(db, desk, {
      patientId: patient.id,
      sittingId: sitting.id,
      date,
      visitType: isFollowUp ? 'follow_up' : 'new',
      openedAt: new Date(),
      fee: withFee
        ? {
            requestId: randomUUID(),
            lines:
              outcome === 'extras' || (outcome !== 'paid' && isFollowUp)
                ? [{ kind: 'service', serviceId, qty: 1 }]
                : [],
            discountPaise: outcome === 'discount' && !isFollowUp ? 50_00 : 0,
            discountReason: 'Regular patient',
            payments: [],
          }
        : null,
    });
    if (outcome === 'cancelled') {
      await cancelAppointment(db, desk, { appointmentId, reason: 'Coming next week' });
    }
    if (billId !== null) {
      if (outcome === 'part paid') await pay(desk, billId, 'half');
      else if (outcome !== 'not paid') await pay(desk, billId);
      if (outcome === 'part paid' || outcome === 'not paid') unpaid.push(billId);
    }
    const isChild = person.years < CHILD_UNTIL;
    return { billId, buyer: { patientId: patient.id, doctorId, isChild } };
  }

  type Buyer = {
    patientId: number;
    doctorId: number;
    isChild?: boolean;
    onIpdAccount?: boolean;
  };
  async function makeBill(
    actor: Actor,
    { patientId, doctorId, onIpdAccount }: Buyer,
    input: Pick<CreateBillInput, 'type' | 'lines'>
  ) {
    const form = { requestId: randomUUID(), discountPaise: 0, payments: [] };
    const { billId } = await createBill(db, actor, {
      ...{ ...form, ...input, patientId, doctorId, onIpdAccount },
    });
    if (!onIpdAccount) await pay(actor, billId);
    return billId;
  }

  async function sell(buyer: Buyer) {
    const items = next(PRESCRIPTIONS[buyer.isChild ? 'child' : 'adult']);
    await makeBill(pharmacy, buyer, {
      type: 'pharmacy',
      lines: items.map(([name, qty]) => ({
        kind: 'medicine',
        medicineId: medicines[name]!,
        qty,
      })),
    });
  }

  async function test(buyer: Buyer, status: LabStatus) {
    const names = next(LAB_ORDERS[buyer.isChild ? 'child' : 'adult']);
    const billId = await makeBill(lab, buyer, {
      type: 'lab',
      lines: names.map((name) => ({ kind: 'lab_test', serviceId: services.lab[name]! })),
    });
    if (status === 'sample_pending') return;
    await setLabStatus(db, lab, { billId, status: 'sample_taken' });
    if (status === 'report_ready') await setLabStatus(db, lab, { billId, status });
  }

  const openStays = new Map<string, number>();

  /** The day's work for one admitted patient, or their admission or discharge. */
  async function ward(stay: (typeof STAYS)[number], daysAgo: number) {
    if (daysAgo > stay.admitted || daysAgo < (stay.discharged ?? 0)) return;
    const person = PEOPLE.find(({ name }) => name === stay.person)!;
    const { id: patientId } = await register(person);
    const { id: doctorId } = clinic.doctorOf(stay.doctor);
    if (daysAgo === stay.admitted) {
      const { admissionId } = await admitPatient(db, desk, {
        patientId,
        doctorId,
        room: stay.room,
        attendantName: stay.attendant,
        attendantPhone: '9000000090',
      });
      openStays.set(stay.person, admissionId);
      await recordPayment(db, desk, {
        requestId: randomUUID(),
        admissionId,
        mode: 'bank',
        amountPaise: stay.deposit * 100,
      });
    }
    const admissionId = openStays.get(stay.person)!;
    if (daysAgo === stay.discharged) {
      const { balancePaise } = await getAdmission(db, desk, admissionId);
      const discountPaise = 300_00;
      await dischargeAndBill(db, desk, {
        requestId: randomUUID(),
        admissionId,
        discountPaise,
        discountReason: 'Long stay',
        payments: [{ mode: 'card', amountPaise: balancePaise - discountPaise }],
      });
      return;
    }
    for (const name of ['Room, one day', 'Nursing, one day', 'Doctor visit']) {
      const serviceId = services.ipd[name]!;
      await addCharge(db, desk, { admissionId, serviceId, qty: 1, doctorId });
    }
    if (daysAgo === stay.admitted - 1) {
      const buyer = { patientId, doctorId, onIpdAccount: true };
      await sell(buyer);
      await test(buyer, 'report_ready');
    }
  }

  for (let daysAgo = PAST_DAYS; daysAgo >= 0; daysAgo--) {
    const isToday = daysAgo === 0;
    const outcomes = isToday ? TODAY : next(PAST);
    const midnight = dayBefore(daysAgo).getTime();
    const closing = midnight + 19.5 * HOUR;
    const end = isToday ? Math.min(now.getTime(), closing) : closing;
    // A demo made at night still has a busy today: it just started early.
    const start = Math.max(midnight, Math.min(midnight + 9 * HOUR, end - 3 * HOUR));
    spread(start, end, outcomes.length * 3 + 2);

    const date = istDate(new Date(midnight));
    const sitting = DOCTORS.filter(({ weekdays }) => weekdays.includes(weekdayOf(date)));
    seenToday.clear();
    for (const stay of STAYS) await ward(stay, daysAgo);
    tick();
    // Someone comes back to pay; the bills of the other days stay pending.
    if (daysAgo % 3 === 2) await pay(desk, unpaid.shift()!);
    tick();

    for (const [i, outcome] of outcomes.entries()) {
      const { billId, buyer } = await visit(date, sitting[i % sitting.length]!, outcome);
      tick();
      const isHere = outcome !== 'cancelled' && outcome !== 'later';
      if (isHere && i % 2 === 0) await sell(buyer);
      tick();
      if (isHere && i % 3 === 0) {
        await test(buyer, isToday ? next(LAB_TODAY) : 'report_ready');
      }
      if (daysAgo === 1 && i === 0) {
        const reason = 'Wrong doctor chosen';
        await cancelBill(db, owner, { billId: billId!, reason, refundMode: 'cash' });
      }
      if (daysAgo === 2 && i === 0) {
        const { batches } = await getMedicine(db, pharmacy, medicines['Ibuprofen 400']!);
        const reason = 'Strip damaged';
        await adjustStock(db, pharmacy, {
          requestId: randomUUID(),
          batchId: batches[0]!.id,
          qtyDelta: -4,
          reason,
        });
      }
      tick();
    }
  }

  // The coming days have bookings too, and one doctor who will be away.
  const away = DOCTORS.at(-1)!;
  for (let ahead = 1; ahead <= 7; ahead++) {
    const date = istDate(dayBefore(-ahead));
    const sitting = DOCTORS.filter(({ weekdays }) => weekdays.includes(weekdayOf(date)));
    if (ahead <= 4) await visit(date, sitting[0]!, 'later');
    if (ahead > 4 && sitting.includes(away)) {
      const { id: doctorId } = clinic.doctorOf(away.name);
      await setDoctorAway(db, desk, { doctorId, date, isAway: true });
    }
  }
}

type Ids = Record<string, number>;
type OpenDoctor = { id: number; sittings: { id: number; weekday: number }[] };

/** Staff, doctors, price lists and stock. */
async function openClinic(db: Db, passwords: Record<Role, string>, today: string) {
  const makeStaff = async (role: Role): Promise<Actor> => {
    const user = { ...STAFF[role], role, password: passwords[role] };
    const id = await insertUser(db, null, { ...user, mustChangePassword: false });
    return { id, role, name: user.fullName };
  };
  const owner = await makeStaff('owner');
  const staff = {
    owner,
    front_desk: await makeStaff('front_desk'),
    pharmacy: await makeStaff('pharmacy'),
    lab: await makeStaff('lab'),
  };

  const settings = await getSettings(db, owner);
  // Not through `updateSettings`, which is switched off in the public demo.
  await db.update(clinicSettings).set({
    address: settings.address || '12 Example Road, Sample Nagar 000000',
    phone: settings.phone || '90000 00000',
    drugLicenceNo: settings.drugLicenceNo || 'DEMO-20B-00000',
    receiptFooter: settings.receiptFooter || 'Get well soon.',
  });

  const doctors: Record<string, OpenDoctor> = {};
  for (const [i, doctor] of DOCTORS.entries()) {
    const { weekdays, startTime, endTime, maxPatients } = doctor;
    const doctorId = await createDoctor(db, owner, {
      name: doctor.name,
      speciality: doctor.speciality,
      qualification: doctor.qualification,
      registrationNo: `DEMO ${i + 1}`,
      newFeePaise: doctor.newFee * 100,
      followUpFeePaise: doctor.followUpFee * 100,
      followUpDays: 7,
      shareBp: 7000,
    });
    await addSittings(db, owner, {
      ...{ doctorId, weekdays, startTime, endTime, maxPatients },
    });
    doctors[doctor.name] = await getDoctor(db, owner, doctorId);
  }

  const services: Record<ServiceDept, Ids> = { opd: {}, ipd: {}, lab: {} };
  for (const dept of ['opd', 'ipd', 'lab'] as const) {
    for (const [name, rupees] of Object.entries(PRICES[dept])) {
      services[dept][name] = await createService(db, owner, {
        ...{ dept, name, pricePaise: rupees * 100 },
        isDoctorFee: name === 'Doctor visit',
      });
    }
  }

  const medicines: Ids = {};
  const delivery: DeliveryRow[] = [];
  for (const [i, medicine] of MEDICINES.entries()) {
    const { name, packSize, packs, expiresInMonths = 18 } = medicine;
    const { medicineId } = await saveMedicine(db, staff.pharmacy, {
      name,
      manufacturer: ['Example Pharma', 'Sample Laboratories', 'Demo Remedies'][i % 3],
      unit: medicine.unit ?? 'tablet',
      reorderLevel: medicine.reorderLevel ?? 0,
      gstRateBp: 500,
      hsn: '3004',
      scheduleH1: medicine.scheduleH1 ?? false,
      isActive: true,
    });
    medicines[name] = medicineId;
    if (packs === 0) continue;
    delivery.push({
      ...{ medicineId, packSize, packs },
      batchNo: `DEMO${String(i + 1).padStart(3, '0')}`,
      expiry: monthEnd(today, expiresInMonths),
      packMrpPaise: medicine.mrp * 100,
    });
  }
  const supplier = 'Sample Distributors';
  await receiveStock(db, staff.pharmacy, {
    requestId: randomUUID(),
    supplier,
    rows: delivery,
  });
  return { staff, services, medicines, doctorOf: (name: string) => doctors[name]! };
}

/** The last day of the month that is `months` after the one of `isoDate`. */
function monthEnd(isoDate: string, months: number): string {
  const [year, month] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year!, month! + months, 0)).toISOString().slice(0, 10);
}

/** 0 is Sunday. */
const weekdayOf = (isoDate: string) => new Date(isoDate).getUTCDay();
