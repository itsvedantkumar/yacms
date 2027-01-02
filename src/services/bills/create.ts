import { and, eq, inArray } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, appointments, doctors, services } from '@/db/schema';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import {
  type BillType,
  type CreatedBill,
  findBillByRequest,
  insertBill,
  type PreparedLine,
} from './insert';
import { lockPatient } from './locks';
import type { PaymentInput } from './money';
import { logSale, takeStock } from './stock';

export type LineInput =
  | { kind: 'consultation'; doctorId: number; visitType: 'new' | 'follow_up' }
  | { kind: 'service'; serviceId: number; qty: number; doctorId?: number }
  | { kind: 'lab_test'; serviceId: number }
  | { kind: 'medicine'; medicineId: number; qty: number }
  | { kind: 'custom'; description: string; amountPaise: number };

export type CreateBillInput = {
  /** Made once per form, so that a double click cannot make two bills. */
  requestId: string;
  type: Exclude<BillType, 'ipd'>;
  patientId: number;
  /** The doctor seen (OPD), who prescribed (pharmacy) or who referred (lab). */
  doctorId?: number;
  prescriberName?: string;
  appointmentId?: number;
  onIpdAccount?: boolean;
  /** With `onIpdAccount`: must be the patient's open admission, which is the default. */
  admissionId?: number;
  lines: LineInput[];
  discountPaise: number;
  discountReason?: string;
  payments: PaymentInput[];
};

const LINE_KINDS: Record<CreateBillInput['type'], LineInput['kind'][]> = {
  opd: ['consultation', 'service', 'custom'],
  pharmacy: ['medicine'],
  lab: ['lab_test'],
};
const MAX_QTY = 9999;

/** Makes an OPD, pharmacy or lab bill. Prices, tax and batches come from the database. */
export async function createBill(
  db: Db,
  actor: Actor,
  input: CreateBillInput
): Promise<CreatedBill> {
  assertCan(actor, `bill.create.${input.type}`);
  assertLines(input.lines, LINE_KINDS[input.type]);
  assertPlace(input);
  return db.transaction(async (tx) => {
    await lockPatient(tx, input.patientId);
    const earlier = await findBillByRequest(tx, input);
    if (earlier) return earlier;

    const admissionId = input.onIpdAccount ? await lockOpenAdmission(tx, input) : null;
    if (input.appointmentId !== undefined) await lockUnbilledVisit(tx, input);
    const lines =
      input.type === 'pharmacy'
        ? await takeStock(
            tx,
            input.lines.filter((line) => line.kind === 'medicine'),
            input.doctorId !== undefined || Boolean(input.prescriberName?.trim())
          )
        : await priceLines(tx, input.lines);
    const consultation = lines.find((line) => line.kind === 'consultation');

    const bill = await insertBill(tx, actor, {
      requestId: input.requestId,
      type: input.type,
      patientId: input.patientId,
      doctorId: input.doctorId ?? consultation?.doctorId,
      prescriberName: input.prescriberName,
      appointmentId: input.appointmentId,
      admissionId,
      lines,
      discountPaise: input.discountPaise,
      discountReason: input.discountReason,
      payments: input.payments,
    });
    if (input.type === 'pharmacy') await logSale(tx, actor, bill.billId, lines);
    if (input.appointmentId !== undefined) {
      await tx
        .update(appointments)
        .set({ billId: bill.billId })
        .where(eq(appointments.id, input.appointmentId));
    }
    return bill;
  });
}

export function assertLines(
  lines: LineInput[],
  kinds: readonly LineInput['kind'][]
): void {
  if (lines.length === 0) {
    throw new ValidationError('Add at least one item to the bill.', 'lines');
  }
  for (const line of lines) {
    if (!kinds.includes(line.kind)) {
      throw new ValidationError('This item cannot be put on this kind of bill.', 'lines');
    }
    if ('qty' in line && !isWholeBetween(line.qty, 1, MAX_QTY)) {
      throw new ValidationError('Enter a quantity from 1 to 9999.', 'lines');
    }
    if (line.kind === 'custom') {
      if (!line.description.trim()) {
        throw new ValidationError('Write what the other item is.', 'lines');
      }
      if (!isWholeBetween(line.amountPaise, 1, Number.MAX_SAFE_INTEGER)) {
        throw new ValidationError(
          'Enter an amount above zero for the other item.',
          'lines'
        );
      }
    }
  }
}

function assertPlace({ type, onIpdAccount, appointmentId }: CreateBillInput): void {
  if (onIpdAccount && type === 'opd') {
    throw new ValidationError('Only pharmacy and lab bills can go on an IPD account.');
  }
  if (appointmentId !== undefined && type !== 'opd') {
    throw new ValidationError('Only an OPD bill can be made for a visit.');
  }
}

function isWholeBetween(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

async function lockOpenAdmission(tx: Db, input: CreateBillInput): Promise<number> {
  const [open] = await tx
    .select({ id: admissions.id })
    .from(admissions)
    .where(
      and(eq(admissions.patientId, input.patientId), eq(admissions.status, 'admitted'))
    )
    .for('no key update');
  if (!open || (input.admissionId !== undefined && input.admissionId !== open.id)) {
    throw new ConflictError(
      'This patient is not admitted, so the bill cannot go on an IPD account.'
    );
  }
  return open.id;
}

async function lockUnbilledVisit(tx: Db, input: CreateBillInput): Promise<void> {
  const [visit] = await tx
    .select()
    .from(appointments)
    .where(
      and(
        eq(appointments.id, input.appointmentId!),
        eq(appointments.patientId, input.patientId)
      )
    )
    .for('no key update');
  if (!visit) throw new NotFoundError('Visit not found.');
  if (visit.status === 'cancelled') throw new ConflictError('This visit was cancelled.');
  if (visit.billId !== null) {
    throw new ConflictError('The fee for this visit is already collected.');
  }
}

/** Prices, tax rates and doctors' shares as they are now in the database. */
export async function priceLines(tx: Db, lines: LineInput[]): Promise<PreparedLine[]> {
  const doctorIds = lines.flatMap((l) => ('doctorId' in l && l.doctorId) || []);
  const serviceIds = lines.flatMap((l) => ('serviceId' in l ? l.serviceId : []));
  const doctorRows = await tx
    .select()
    .from(doctors)
    .where(inArray(doctors.id, doctorIds));
  const serviceRows = await tx
    .select()
    .from(services)
    .where(and(inArray(services.id, serviceIds), eq(services.isActive, true)));

  const doctorOf = (id: number) => {
    const doctor = doctorRows.find((row) => row.id === id);
    if (!doctor) throw new NotFoundError('Doctor not found.');
    return doctor;
  };
  const serviceOf = (id: number, dept: 'opd' | 'lab') => {
    const service = serviceRows.find((row) => row.id === id && row.dept === dept);
    if (!service) {
      throw new NotFoundError('An item on this bill is no longer on the price list.');
    }
    return service;
  };

  return lines.map((line): PreparedLine => {
    switch (line.kind) {
      case 'consultation': {
        const doctor = doctorOf(line.doctorId);
        const isNew = line.visitType === 'new';
        return {
          kind: line.kind,
          description: `${isNew ? 'Consultation' : 'Follow-up consultation'}, ${doctor.name}`,
          ...priced(1, isNew ? doctor.newFeePaise : doctor.followUpFeePaise),
          gstRateBp: 0,
          doctorId: doctor.id,
          shareBp: doctor.shareBp,
        };
      }
      case 'service':
      case 'lab_test': {
        const isTest = line.kind === 'lab_test';
        const service = serviceOf(line.serviceId, isTest ? 'lab' : 'opd');
        // Only a doctor's fee has a share for a doctor.
        const doctorId = !isTest && service.isDoctorFee ? line.doctorId : undefined;
        if (service.isDoctorFee && doctorId === undefined) {
          throw new ValidationError(`Choose the doctor for ${service.name}.`, 'lines');
        }
        return {
          kind: line.kind,
          description: service.name,
          ...priced(isTest ? 1 : line.qty, service.pricePaise),
          gstRateBp: service.gstRateBp,
          hsnSac: service.sac,
          serviceId: service.id,
          ...(doctorId !== undefined && {
            doctorId,
            shareBp: doctorOf(doctorId).shareBp,
          }),
        };
      }
      case 'custom':
        return {
          kind: line.kind,
          description: line.description.trim(),
          ...priced(1, line.amountPaise),
          gstRateBp: 0,
        };
      case 'medicine':
        throw new Error('Medicines are priced from their batch in takeStock');
    }
  });
}

const priced = (qty: number, unitPricePaise: number) => ({
  qty,
  unitPricePaise,
  grossPaise: qty * unitPricePaise,
});
