import { z } from 'zod';
import { owedForVisit } from '@/app/(app)/opd/visit-money';
import { can } from '@/auth/permissions';
import { moneyText } from '@/components/money-text';
import type { Db } from '@/db/client';
import { istDate } from '@/domain/dates';
import { WEEKDAYS } from '@/domain/sittings';
import { countUnits, formatExpiry } from '@/domain/stock';
import {
  DAYS_AHEAD,
  listOpd,
  type OpdDoctor,
  openSittings,
} from '@/services/appointments';
import { countNames, type OpenedLink } from '@/services/assistant-links';
import type { PaymentMode } from '@/services/bills';
import { admittedNow } from '@/services/home-numbers';
import { dues, duesTotal, owedByPatient, visitsAround } from '@/services/patient-history';
import { findPatientByNumber, isCalendarDay, searchPatients } from '@/services/patients';
import { dayEnd } from '@/services/reports';
import { expiringSoon, lowStock } from '@/services/stock';
import { dayWord, findMedicinesSchema } from './changes';
import {
  answer,
  inLines,
  onOneLine,
  READ_ONLY,
  type Tool,
  tool,
  type ToolContext,
  ToolRefusal,
  type ToolResult,
} from './tool';

/*
 * What a link answers once the owner has allowed it. The services give more than may be
 * told, such as phone numbers and birth dates, so every answer names its fields one by
 * one. The queries run one after the other: a link takes one connection at a time.
 */

const DAY_MS = 24 * 60 * 60_000;
const PATIENTS_SHOWN = 10;
const UPCOMING_SHOWN = 3;
const LIST_SHOWN = 50;

const daySchema = z.strictObject({
  date: z.string().optional().describe('A day up to today, YYYY-MM-DD. Left out: today.'),
});
const sittingsSchema = z.strictObject({
  doctorId: z
    .int()
    .min(1)
    .optional()
    .describe('Id of one doctor, from an earlier answer. Left out: all doctors.'),
  from: z
    .string()
    .optional()
    .describe(
      `First day, YYYY-MM-DD, from today to ${DAYS_AHEAD} days ahead. Left out: today.`
    ),
  days: z.int().min(1).max(7).default(7).describe('How many days, 1 to 7.'),
});
const visitsSchema = z.strictObject({
  date: z
    .string()
    .optional()
    .describe('A day, YYYY-MM-DD, also one to come. Left out: today.'),
});
const patientsSchema = z.strictObject({
  query: findMedicinesSchema.shape.query.describe(
    'Part of the name, the patient number, or a whole 10-digit phone number. 2 to 60 characters.'
  ),
});
const nothingSchema = z.strictObject({});

/** The tools that answer questions. Only for links the owner has allowed to. */
export const ANSWER_TOOLS: Record<string, Tool> = {
  day_summary: tool({
    area: 'day',
    title: 'Numbers of a day',
    description:
      "One day's money in rupees: collected by mode, less refunds, and the bills made. \"whose\" says whether both are everyone's, or only what this person took and the bills this person made. For whoever may see them: each staff member's collection; the visits booked, without those of a doctor who is away, and what is still to collect for them; and, for today only, all pending payments and how many patients are admitted. The IPD bills are without the pharmacy and lab bills in them.",
    annotations: READ_ONLY,
    schema: daySchema,
    run: daySummary,
  }),
  list_sittings: tool({
    area: 'visits',
    title: 'List sittings',
    description:
      'Sittings of the doctors with the free places of each, up to 7 days at a time. Use it before booking or moving a visit, and to get the id of a doctor. A closed sitting (full, or the doctor is away) cannot be booked. isOver: the hours of today have passed, but it can still be booked.',
    annotations: READ_ONLY,
    schema: sittingsSchema,
    run: listSittings,
  }),
  list_visits: tool({
    area: 'visits',
    title: 'List visits',
    description:
      'The visits booked on one day, by doctor and sitting, with token, name, patient number and what is owed in rupees: the fee, or the rest of the bill. When the doctor is away, that is not collected until the visit is moved.',
    annotations: READ_ONLY,
    schema: visitsSchema,
    run: listVisits,
  }),
  find_patients: tool({
    area: 'find_patients',
    title: 'Find patients',
    description: `Find patients by part of the name, by patient number or by a whole phone number: at most ${PATIENTS_SHOWN}, with name and patient number. For whoever may see them: the next ${UPCOMING_SHOWN} visits (away: the doctor is away on that day, so the patient has to be called), the last one before today, and what the patient owes now, in rupees.`,
    annotations: READ_ONLY,
    schema: patientsSchema,
    run: findPatients,
  }),
  list_pending_payments: tool({
    area: 'dues',
    title: 'List pending payments',
    description: `The bills with money still to come: how many, the total in rupees, and the ${LIST_SHOWN} oldest with the patient of each. Fees of visits without a bill are not in it.`,
    annotations: READ_ONLY,
    schema: nothingSchema,
    run: listPendingPayments,
  }),
  stock_alerts: tool({
    area: 'stock_counts',
    title: 'Stock running low or expiring',
    description: `Medicines that run low, and batches in stock that have expired or expire within 90 days. At most ${LIST_SHOWN} of each; the counts are of all.`,
    annotations: READ_ONLY,
    schema: nothingSchema,
    run: stockAlerts,
  }),
};

/** A real day that the database takes too: it knows no year 0. */
const isDay = (text: string) => isCalendarDay(text) && text >= '2000-01-01';

const person = ({ name, uhid }: { name: string; uhid: string }) => ({
  patientNo: uhid,
  name: onOneLine(name),
});

/** Before the answer, so that a refusal has told nothing. */
const countPatients = (db: Db, link: OpenedLink, patientIds: number[]) =>
  countNames(db, link, new Set(patientIds).size);

// Numbers of a day

type Sum = PaymentMode | 'total';
const inRupees = (sums: Record<`${Sum}Paise`, number>): Record<Sum, string> => ({
  total: moneyText(sums.totalPaise),
  cash: moneyText(sums.cashPaise),
  upi: moneyText(sums.upiPaise),
  card: moneyText(sums.cardPaise),
  bank: moneyText(sums.bankPaise),
});
const modesInWords = ({ total, cash, upi, card, bank }: Record<Sum, string>) =>
  `${total} rupees (cash ${cash}, UPI ${upi}, card ${card}, bank ${bank})`;

async function daySummary(
  { db, link: { actor, areas } }: ToolContext,
  { date: asked }: z.output<typeof daySchema>
): Promise<ToolResult> {
  const today = istDate();
  const date = asked ?? today;
  if (!isDay(date) || date > today) {
    throw new ToolRefusal('Give a day up to today, as YYYY-MM-DD.');
  }
  const isToday = date === today;
  const isEveryones = can(actor, 'report.all');
  const report = await dayEnd(db, actor, { date });
  const whose = isEveryones ? 'everyone' : actor.name;
  const collected = {
    ...inRupees(report.totals),
    refunded: moneyText(report.totals.refundedPaise),
  };
  const staff = isEveryones
    ? report.staff.map(({ name, ...sums }) => ({ name, ...inRupees(sums) }))
    : null;
  const bills = report.departments.map(({ type, count, totalPaise }) => ({
    ...{ type, count, total: moneyText(totalPaise) },
  }));
  const visits = areas.includes('visits')
    ? visitSums(await listOpd(db, actor, { date }))
    : null;
  const due = isToday && areas.includes('dues') ? await duesTotal(db, actor) : null;
  const pending = due && { bills: due.count, total: moneyText(due.paise) };
  const admitted =
    isToday && can(actor, 'admission.list') ? (await admittedNow(db, actor)).now : null;

  const made = isEveryones ? '' : ` by ${whose} only`;
  const lines = [
    `Day ${date}${isToday ? ', today' : `; today is ${today}`}`,
    `Collected ${isEveryones ? 'from everyone' : `by ${whose} only`}: ${modesInWords(collected)}; ${collected.refunded} rupees refunded are already taken off`,
    ...(staff ?? []).map(({ name, ...sums }) => `  ${name}: ${modesInWords(sums)}`),
    ...(bills.length === 0
      ? [`No bills made${made}`]
      : bills.map(
          ({ type, count, total }) =>
            `Bills made${made}, ${type}: ${count}, ${total} rupees`
        )),
    ...(visits
      ? [`Visits booked: ${visits.booked}, ${visits.toCollect} rupees still to collect`]
      : []),
    ...(pending
      ? [`Pending payments: ${pending.bills} bills, ${pending.total} rupees`]
      : []),
    ...(admitted === null ? [] : [`Patients admitted now: ${admitted}`]),
  ];
  return answer(inLines(lines), {
    ...{ today, date, whose, collected },
    ...(staff && { staff }),
    bills,
    ...(visits && { visits }),
    ...(pending && { pending }),
    ...(admitted !== null && { admittedNow: admitted }),
  });
}

/** As Home counts them: a doctor who is away sees nobody, so nothing is collected. */
function visitSums(doctors: OpdDoctor[]) {
  const booked = doctors
    .filter(({ isAway }) => !isAway)
    .flatMap(({ sittings }) => sittings.flatMap(({ visits }) => visits))
    .filter(({ status }) => status === 'booked');
  const paise = booked.reduce((sum, visit) => sum + owedForVisit(visit), 0);
  return { booked: booked.length, toCollect: moneyText(paise) };
}

// Visits

async function listSittings(
  { db, link }: ToolContext,
  { doctorId, from: asked, days }: z.output<typeof sittingsSchema>
): Promise<ToolResult> {
  const { today, doctors } = await openSittings(db, link.actor);
  const dayAfter = (day: string, count: number) =>
    new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
  const from = asked ?? today;
  const lastDay = dayAfter(today, DAYS_AHEAD);
  if (!isDay(from) || from < today || from > lastDay) {
    throw new ToolRefusal(
      `Give a day from today to ${DAYS_AHEAD} days ahead, as YYYY-MM-DD.`
    );
  }
  if (doctorId !== undefined && !doctors.some(({ id }) => id === doctorId)) {
    throw new ToolRefusal(
      'No doctor on the list has this id. Leave doctorId out to see all doctors.'
    );
  }
  const end = dayAfter(from, days - 1);
  const to = end < lastDay ? end : lastDay;
  const sittings = doctors
    .filter(({ id }) => doctorId === undefined || id === doctorId)
    .flatMap((doctor) =>
      doctor.sittings
        .filter(({ date }) => date >= from && date <= to)
        .map(({ id, date, startTime, endTime, booked, maxPatients, closed, isOver }) => ({
          ...{ sittingId: id, doctorId: doctor.id, doctor: doctor.name, date },
          day: dayWord(
            WEEKDAYS.find(({ value }) => value === new Date(date).getUTCDay())!
          ),
          ...{ start: startTime.slice(0, 5), end: endTime.slice(0, 5) },
          ...{ booked, maxPatients, free: closed ? 0 : maxPatients - booked },
          ...{ closed, isOver },
        }))
    );
  const lines = sittings.map((sitting) =>
    [
      `sitting id ${sitting.sittingId}: ${sitting.doctor} (doctor id ${sitting.doctorId})`,
      `${sitting.day} ${sitting.date}, ${sitting.start} to ${sitting.end}`,
      `${sitting.booked} booked, ${sitting.free} of ${sitting.maxPatients} places free`,
      ...(sitting.closed
        ? [`closed: ${sitting.closed === 'away' ? 'doctor away' : 'full'}`]
        : []),
      ...(sitting.isOver ? ['hours are over'] : []),
    ].join(', ')
  );
  const text =
    lines.length > 0
      ? inLines([`${from} to ${to}; today is ${today}`, ...lines])
      : 'No sittings in these days.';
  return answer(text, { today, from, to, sittings });
}

async function listVisits(
  { db, link }: ToolContext,
  { date: asked }: z.output<typeof visitsSchema>
): Promise<ToolResult> {
  const today = istDate();
  const date = asked ?? today;
  if (!isDay(date)) throw new ToolRefusal('Give a day, as YYYY-MM-DD.');
  const opd = (await listOpd(db, link.actor, { date }))
    .map((doctor) => ({
      ...doctor,
      sittings: doctor.sittings
        .map((sitting) => ({
          ...sitting,
          visits: sitting.visits.filter(({ status }) => status === 'booked'),
        }))
        .filter(({ visits }) => visits.length > 0),
    }))
    .filter(({ sittings }) => sittings.length > 0);
  const booked = opd.flatMap(({ sittings }) => sittings.flatMap(({ visits }) => visits));
  await countPatients(
    db,
    link,
    booked.map(({ patient }) => patient.id)
  );

  const doctors = opd.map(({ id, name, isAway, sittings }) => ({
    ...{ doctorId: id, doctor: name, away: isAway },
    sittings: sittings.map(({ id, startTime, endTime, visits }) => ({
      ...{ sittingId: id, start: startTime.slice(0, 5), end: endTime.slice(0, 5) },
      visits: visits.map((visit) => ({
        ...{ visitId: visit.id, token: visit.tokenNo, ...person(visit.patient) },
        ...{ type: visit.visitType, hasBill: visit.bill !== null },
        owed: moneyText(owedForVisit(visit)),
      })),
    })),
  }));
  const lines = doctors.flatMap(({ doctorId, doctor, away, sittings }) => [
    `${doctor}${away ? ', AWAY on this day: these patients have to be called, and nothing is collected until a visit is moved' : ''} (doctor id ${doctorId})`,
    ...sittings.flatMap(({ sittingId, start, end, visits }) => [
      `  sitting id ${sittingId}: ${start} to ${end}`,
      ...visits.map(
        ({ visitId, token, name, patientNo, type, hasBill, owed }) =>
          `    token ${token}, visit id ${visitId}: ${name} (${patientNo}), ${type === 'new' ? 'new visit' : 'follow-up'}, ${hasBill ? 'with a bill' : 'no bill yet'}, owes ${owed} rupees`
      ),
    ]),
  ]);
  const text =
    lines.length > 0
      ? inLines([`Visits on ${date}; today is ${today}`, ...lines])
      : 'No visits are booked on this day.';
  return answer(text, { today, date, doctors });
}

// Patients

async function findPatients(
  { db, link }: ToolContext,
  { query }: z.output<typeof patientsSchema>
): Promise<ToolResult> {
  const { actor, areas } = link;
  // `+91 98123 45678` is how people write one.
  const digits = /^\+?\d[\d\s-]*$/.test(query)
    ? query.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '')
    : null;
  // The search takes the beginning of a phone number, which would list people by it.
  const found =
    digits !== null && digits.length !== 10
      ? [await findPatientByNumber(db, actor, digits)].filter((one) => one !== null)
      : await searchPatients(db, actor, digits ?? query);
  const hasMore = found.length > PATIENTS_SHOWN;
  const shown = found.slice(0, PATIENTS_SHOWN);
  const patientIds = shown.map(({ id }) => id);
  // Also when nobody fits: that tells something too, and would be a free guess.
  await countNames(db, link, Math.max(1, patientIds.length));

  const around = areas.includes('visits')
    ? await visitsAround(db, actor, patientIds)
    : null;
  const owed = areas.includes('dues') ? await owedByPatient(db, actor, patientIds) : null;
  const patients = shown.map(({ id, name, uhid }) => {
    const visits = around?.get(id);
    return {
      ...person({ name, uhid }),
      ...(visits && {
        upcoming: visits.upcoming.slice(0, UPCOMING_SHOWN).map((visit) => ({
          ...{ visitId: visit.id, date: visit.date, start: visit.startTime.slice(0, 5) },
          ...{ doctor: visit.doctorName, away: visit.isAway },
          hasBill: visit.billId !== null,
        })),
        lastVisit: visits.last && {
          ...{ date: visits.last.date, doctor: visits.last.doctorName },
        },
      }),
      ...(owed && { owed: moneyText(owed.get(id) ?? 0) }),
    };
  });
  const today = istDate();
  const lines = patients.flatMap(({ name, patientNo, upcoming, lastVisit, owed }) => [
    `${name} (${patientNo})${owed === undefined ? '' : `, owes ${owed} rupees`}`,
    ...(upcoming ?? []).map(
      ({ visitId, date, start, doctor, away, hasBill }) =>
        `  visit id ${visitId}: ${date} ${start}, ${doctor}${away ? ', who is AWAY on this day: the patient has to be called' : ''}, ${hasBill ? 'with a bill' : 'no bill yet'}`
    ),
    ...(lastVisit ? [`  last visit: ${lastVisit.date}, ${lastVisit.doctor}`] : []),
  ]);
  const text =
    lines.length > 0
      ? inLines([
          `Today is ${today}`,
          ...lines,
          ...(hasMore ? ['There are more. Ask for more of the name.'] : []),
        ])
      : 'No patient fits.';
  return answer(text, { today, hasMore, patients });
}

async function listPendingPayments({ db, link }: ToolContext): Promise<ToolResult> {
  const { count, paise } = await duesTotal(db, link.actor);
  const rows = await dues(db, link.actor, { limit: LIST_SHOWN });
  await countPatients(
    db,
    link,
    rows.map(({ patientId }) => patientId)
  );
  const today = istDate();
  const total = moneyText(paise);
  const oldest = rows.map((row) => ({
    ...{ billNo: row.billNo, type: row.type, date: istDate(row.createdAt) },
    ...person({ name: row.patientName, uhid: row.uhid }),
    owed: moneyText(row.balancePaise),
  }));
  const lines = oldest.map(
    ({ billNo, type, date, patientNo, name, owed }) =>
      `${date}, ${type} bill ${billNo}: ${name} (${patientNo}) owes ${owed} rupees`
  );
  const shown = count > oldest.length ? `; the ${oldest.length} oldest are` : '';
  const text =
    lines.length > 0
      ? inLines([
          `Today is ${today}`,
          `${total} rupees are pending on ${count} ${count === 1 ? 'bill' : 'bills'}${shown}:`,
          ...lines,
        ])
      : 'Nothing is pending.';
  return answer(text, { today, total, bills: count, oldest });
}

// Stock

async function stockAlerts({ db, link }: ToolContext): Promise<ToolResult> {
  const lowRows = await lowStock(db, link.actor);
  const expiringRows = await expiringSoon(db, link.actor);
  const today = istDate();
  const low = lowRows.slice(0, LIST_SHOWN).map((row) => ({
    ...{ medicineId: row.id, name: row.name, manufacturer: row.manufacturer },
    ...{ unitsLeft: row.inStock, unit: row.unit, runningLowAt: row.reorderLevel },
  }));
  const expiring = expiringRows.slice(0, LIST_SHOWN).map((row) => ({
    ...{ name: row.medicineName, batchNo: row.batchNo, expiry: formatExpiry(row.expiry) },
    ...{ expired: row.isExpired, unitsLeft: row.qtyOnHand, unit: row.unit },
  }));
  const heading = (what: string, count: number, shown: number) =>
    `${what}: ${count}${count > shown ? `, the first ${shown} are` : ''}`;
  const lines = [
    `Today is ${today}`,
    heading('Running low', lowRows.length, low.length),
    ...low.map(
      ({ medicineId, name, manufacturer, unitsLeft, unit, runningLowAt }) =>
        `  id ${medicineId}: ${name}, manufacturer ${manufacturer ?? 'not given'}: ${countUnits(unitsLeft, unit)} left, runs low at ${runningLowAt}`
    ),
    heading('Expired or expiring within 90 days', expiringRows.length, expiring.length),
    ...expiring.map(
      ({ name, batchNo, expiry, expired, unitsLeft, unit }) =>
        `  ${name}, batch ${batchNo}: ${expired ? 'EXPIRED' : 'expires'} ${expiry}, ${countUnits(unitsLeft, unit)} left`
    ),
  ];
  const text =
    low.length + expiring.length > 0
      ? inLines(lines)
      : 'Nothing runs low or expires soon.';
  return answer(text, {
    today,
    ...{ lowCount: lowRows.length, low },
    ...{ expiringCount: expiringRows.length, expiring },
  });
}
