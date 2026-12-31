import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Actor } from '@/auth/permissions';
import { moneyText } from '@/components/money-text';
import type { Db } from '@/db/client';
import { istDate } from '@/domain/dates';
import { ValidationError } from '@/domain/errors';
import { WEEKDAYS } from '@/domain/sittings';
import { countUnits, formatExpiry } from '@/domain/stock';
import {
  cleanDrafts,
  DRAFT_MINUTES,
  draftEnd,
  finishDraft,
  holdLink,
  keepDraft,
  lockLink,
  lockNewPatients,
  type OpenedLink,
  PATIENTS_PER_DRAFT,
  takeDraft,
} from '@/services/assistant-links';
import { listServices } from '@/services/catalog';
import { listDoctorsWithSittings } from '@/services/doctors';
import { checkPatient, findDuplicates } from '@/services/patients';
import {
  cleanUploads,
  holdPhotos,
  isPrescriptionDay,
  keepBillPhotos,
  keepPrescription,
  PHOTO_PENDING_MINUTES,
  PRESCRIPTIONS_PER_DRAFT,
} from '@/services/photos';
import { lookUpMedicines, unitsInStock } from '@/services/stock';
import {
  type Applied,
  applyChanges,
  describeChanges,
  type Done,
  type FoundPrescription,
  patientInput,
} from './apply';
import { ANSWER_TOOLS } from './answers';
import { AREA_WORDS, type LinkArea, moreAreas } from './areas';
import {
  AREA_OF,
  ChangeRefused,
  count,
  countChanges,
  dayWord,
  type DraftContent,
  findMedicinesSchema,
  forChange,
  isRefusal,
  listDoctorsSchema,
  listPricesSchema,
  type Numbered,
  numbered,
  ofType,
  prepareSchema,
  prepareSchemaFor,
  saveSchema,
} from './changes';
import { WHO_SAYS_YES } from './instructions';
import { REQUEST_TOOLS } from './requests';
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
import {
  checkVisitChanges,
  describeVisitChanges,
  findPeople,
  patientByNumber,
  type Person,
  visitsResult,
} from './visit-changes';

const NOT_PREPARED = 'Nothing was prepared.';
const NOT_SAVED = 'Nothing was saved.';

const TOOLS: Record<string, Tool> = {
  find_medicines: tool({
    area: 'stock',
    title: 'Find medicines',
    description: (areas) =>
      `Find medicines by any part of the name, also those no longer sold: id, name, manufacturer, and the newest batches with expiry, month of manufacture, pack size and MRP. ${areas.includes('stock_counts') ? 'unitsLeft is how many units can still be sold.' : 'It does not say how much is in stock.'} Use it before adding stock or a medicine, and use the id of what is there. At most 20 medicines and 10 batches of each.`,
    annotations: READ_ONLY,
    schema: findMedicinesSchema,
    run: findMedicines,
  }),
  list_doctors: tool({
    area: 'doctors',
    title: 'List doctors',
    description:
      'All doctors with their ids, fees, and weekly sittings with the id of each. Use it before adding or changing a doctor.',
    annotations: READ_ONLY,
    schema: listDoctorsSchema,
    run: listDoctors,
  }),
  list_prices: tool({
    area: 'prices',
    title: 'List prices',
    description:
      'One price list, opd, ipd or lab, with the id, name and price of each line. Use it before adding or changing a price.',
    annotations: READ_ONLY,
    schema: listPricesSchema,
    run: listPrices,
  }),
  prepare: tool({
    title: 'Prepare changes',
    description: `Check changes and get a summary and a draft id. This saves nothing. Send everything that belongs together in one call, because a new draft replaces the one before, which can then no longer be saved. Then show the person the whole summary and ask whether to save it. A draft can be saved for ${DRAFT_MINUTES} minutes; after a correction, prepare all of it again. A photo to keep is uploaded first; the instructions say how.`,
    annotations: {
      ...{ readOnlyHint: false, destructiveHint: false },
      ...{ idempotentHint: false, openWorldHint: false },
    },
    schema: prepareSchema,
    schemaFor: prepareSchemaFor,
    refused: NOT_PREPARED,
    run: prepare,
  }),
  save: tool({
    title: 'Save a draft',
    description: `Save a draft from prepare, all of it or nothing. ${WHO_SAYS_YES} A draft is saved once: calling again returns the first result.`,
    annotations: {
      ...{ readOnlyHint: false, destructiveHint: false },
      ...{ idempotentHint: true, openWorldHint: false },
    },
    schema: saveSchema,
    refused: NOT_SAVED,
    run: save,
  }),
  ...ANSWER_TOOLS,
  ...REQUEST_TOOLS,
};

const isOpenTo = ({ area }: Tool, areas: LinkArea[]) => !area || areas.includes(area);

/** `tools/list`: only what the person behind the link may do. */
export function toolList(areas: LinkArea[]) {
  return Object.entries(TOOLS)
    .filter(([, entry]) => isOpenTo(entry, areas))
    .map(([name, { title, description, annotations, schemaFor }]) => {
      const inputSchema = z.toJSONSchema(schemaFor(areas), { io: 'input' });
      delete inputSchema.$schema;
      const words = typeof description === 'string' ? description : description(areas);
      return { name, title, description: words, inputSchema, annotations };
    });
}

/** Runs a tool; null for a name that `toolList` does not have for this link. */
export async function callTool(
  context: ToolContext,
  name: string,
  args: unknown
): Promise<ToolResult | null> {
  const entry = Object.hasOwn(TOOLS, name) ? TOOLS[name]! : undefined;
  if (!entry || !isOpenTo(entry, context.link.areas)) return null;
  try {
    return await entry.run(context, args);
  } catch (error) {
    if (!(error instanceof ToolRefusal) && !isRefusal(error)) throw error;
    return { content: [{ type: 'text', text: error.message }], isError: true };
  }
}

// Looking things up

async function findMedicines(
  { db, link }: ToolContext,
  { query }: z.output<typeof findMedicinesSchema>
): Promise<ToolResult> {
  const found = await lookUpMedicines(db, link.actor, query);
  const ids = found.map(({ id }) => id);
  const left = link.areas.includes('stock_counts')
    ? await unitsInStock(db, link.actor, ids)
    : null;
  const list = found.map(({ id, name, manufacturer, unit, isActive, batches }) => ({
    ...{ id, name, manufacturer, unit, sold: isActive },
    ...(left && { unitsLeft: left.get(id) ?? 0 }),
    batches: batches.map(({ batchNo, expiry, mfgDate, packSize, packMrpPaise }) => ({
      batchNo,
      expiry: formatExpiry(expiry),
      manufactured: mfgDate && formatExpiry(mfgDate),
      packSize,
      packMrp: moneyText(packMrpPaise),
    })),
  }));
  const lines = list.flatMap(({ id, name, manufacturer, unit, sold, ...more }) => [
    [
      `id ${id}: ${name}, manufacturer ${manufacturer ?? 'not given'}, counted in ${unit}`,
      ...(more.unitsLeft === undefined
        ? []
        : [`${countUnits(more.unitsLeft, unit)} left`]),
      ...(sold ? [] : ['no longer sold']),
    ].join(', '),
    ...more.batches.map(
      ({ batchNo, expiry, manufactured, packSize, packMrp }) =>
        `  batch ${batchNo}: made ${manufactured ?? 'not given'}, expires ${expiry}, pack of ${packSize}, MRP ${packMrp} rupees a pack`
    ),
  ]);
  const text = inLines(lines) || 'No medicine has this in its name.';
  return answer(text, { medicines: list });
}

async function listDoctors({ db, link }: ToolContext): Promise<ToolResult> {
  const rows = await listDoctorsWithSittings(db, link.actor);
  // Named one by one: `shareBp` is in the rows and must not be in the answer.
  const list = rows.map((row) => ({
    id: row.id,
    name: row.name,
    speciality: row.speciality,
    qualification: row.qualification,
    registrationNo: row.registrationNo,
    newFee: moneyText(row.newFeePaise),
    followUpFee: moneyText(row.followUpFeePaise),
    followUpDays: row.followUpDays,
    onList: row.isActive,
    sittings: row.sittings.map(({ id, weekday, startTime, endTime, maxPatients }) => ({
      ...{ id, day: dayWord(WEEKDAYS.find(({ value }) => value === weekday)!) },
      maxPatients,
      ...{ start: startTime.slice(0, 5), end: endTime.slice(0, 5) },
    })),
  }));
  const lines = list.flatMap((doctor) => [
    [
      `id ${doctor.id}: ${doctor.name}, ${doctor.speciality}`,
      `qualification ${doctor.qualification ?? 'not given'}`,
      `registration number ${doctor.registrationNo ?? 'not given'}`,
      `new visit ${doctor.newFee} rupees`,
      `follow-up ${doctor.followUpFee} rupees within ${doctor.followUpDays} days`,
      ...(doctor.onList ? [] : ['no longer on the list']),
    ].join(', '),
    ...doctor.sittings.map(
      ({ id, day, start, end, maxPatients }) =>
        `  sitting id ${id}: ${day} ${start} to ${end}, at most ${maxPatients} patients`
    ),
  ]);
  return answer(inLines(lines) || 'There are no doctors yet.', { doctors: list });
}

async function listPrices(
  { db, link }: ToolContext,
  { list }: z.output<typeof listPricesSchema>
): Promise<ToolResult> {
  const rows = await listServices(db, link.actor, list);
  const items = rows.map(({ id, name, pricePaise, isActive }) => ({
    ...{ id, name, price: moneyText(pricePaise), onList: isActive },
  }));
  const lines = items.map(
    ({ id, name, price, onList }) =>
      `id ${id}: ${name}, ${price} rupees${onList ? '' : ', no longer on the list'}`
  );
  const title = `The ${list} price list`;
  const text = lines.length > 0 ? inLines([`${title}:`, ...lines]) : `${title} is empty.`;
  return answer(text, { list, items });
}

// Adding and changing

const LOOK_ALIKES_SHOWN = 5;

/** What `keepDraft` keeps for `save`. */
type StoredDraft = DraftContent & {
  /** The changes whose batch was not in stock, so that the summary shows it as new. */
  newBatches: number[];
  /** Numbers and dates, no name. In the order of the changes. */
  prescriptions: Pick<
    FoundPrescription,
    'position' | 'patientId' | 'patientNo' | 'writtenOn'
  >[];
  /** Whose visits and details are changed. Not in a draft from before there were such. */
  people?: Person[];
};

async function prepare(
  { db, link }: ToolContext,
  content: DraftContent
): Promise<ToolResult> {
  const { supplier, changes } = content;
  assertAreas(link, content);
  const all = numbered(changes);
  const newPatients = ofType(all, 'patient');
  const prescriptions = ofType(all, 'prescription');
  assertPhotosFit(content);
  // Without the new patients: a rollback does not give their numbers back.
  const others = all.filter(
    ({ change }) => change.type !== 'patient' && change.type !== 'prescription'
  );
  const draftId = randomUUID();
  await cleanDrafts(db);
  await cleanUploads(db);
  const { applied, alike, found, visitBlocks } = await refusedAs(
    NOT_PREPARED,
    async () => {
      await checkPeople(newPatients);
      await checkPrescriptions(prescriptions);
      await checkVisitChanges(all);
      // One transaction from the trial to the draft, so that of two calls at the same time
      // the link does the work of one only, on one connection.
      return db.transaction(async (tx) => {
        await holdLink(tx, link);
        const people = await findPeople(tx, link.actor, all);
        const { applied, visitBlocks } = await tryOut(tx, async (trial) => {
          const draft = { draftId, supplier, changes: others, people };
          const applied = await applyChanges(trial, link.actor, draft);
          const done = [others, people, applied] as const;
          const visitBlocks = await describeVisitChanges(trial, link.actor, ...done);
          return { applied, visitBlocks };
        });
        assertChangesSomething(applied);
        const alike = await findLookAlikes(tx, link.actor, newPatients);
        const newBatches = applied.stock
          .filter(({ isKnownBatch }) => !isKnownBatch)
          .map(({ position }) => position);
        const now = new Date();
        // Before the patients are looked up: without a photo of its own a link does not
        // learn whether a number is somebody's.
        await holdAllPhotos(tx, link, draftId, content, now);
        const found = await findPrescriptions(tx, link.actor, prescriptions);
        const stored: StoredDraft = {
          ...{ ...content, newBatches },
          prescriptions: found.map(({ position, patientId, patientNo, writtenOn }) => ({
            ...{ position, patientId, patientNo, writtenOn },
          })),
          people: people.map(({ position, patientId, patientNo }) => ({
            ...{ position, patientId, patientNo },
            visitType: applied.booked.find((visit) => visit.position === position)
              ?.visitType,
          })),
        };
        // Before the answer: it counts how many patients the link has asked about.
        const draft = {
          ...{ id: draftId, content: stored, items: countChanges(changes) },
          patients: newPatients.length + prescriptions.length + people.length,
          // All of them, for `save` to know who is new since. The answer has fewer.
          lookAlikes: patientNumbers(alike),
        };
        await keepDraft(tx, link, draft, now);
        return { applied, alike, found, visitBlocks };
      });
    }
  );

  const shown = firstLookAlikes(alike);
  const summary = describeChanges(content, applied, shown, found, visitBlocks);
  const lookAlikes = patientNumbers(shown);
  const notes = [
    `Draft id: ${draftId}. After a yes, call save with it within ${DRAFT_MINUTES} minutes.`,
    ...(lookAlikes.length > 0
      ? [
          `Look-alikes: ${lookAlikes.join(', ')}. Ask whether to add these new patients all the same. Only after a yes, call save with addLookAlikes: true.`,
        ]
      : []),
  ];
  return answer([summary, notes.join('\n')].join('\n\n'), {
    draft: draftId,
    expiresInMinutes: DRAFT_MINUTES,
    summary,
    lookAlikes,
  });
}

/** What `finishDraft` keeps for a second `save`. */
type SavedResult = { text: string; structured: Record<string, unknown> };

async function save(
  { db, link }: ToolContext,
  { draft: draftId, addLookAlikes = false }: z.output<typeof saveSchema>
): Promise<ToolResult> {
  return db.transaction(async (tx) => {
    const draft = await takeDraft(tx, link, draftId);
    if (draft === null) throw new ToolRefusal('No such draft. Call prepare again.');
    if (draft === 'expired') {
      throw new ToolRefusal(
        `This draft can no longer be saved: it is older than ${DRAFT_MINUTES} minutes, or a newer one replaced it. Call prepare again and show the new summary.`
      );
    }
    if ('saved' in draft) {
      const { text, structured } = draft.saved as SavedResult;
      return answer(`This was already saved.\n${text}`, structured);
    }
    // Written by `prepare` from checked arguments.
    const content = draft.content as StoredDraft;
    const { supplier, changes, newBatches, people = [] } = content;
    // The person may have another role by now.
    assertAreas(link, content);
    const all = numbered(changes);
    const others = all.filter(({ change }) => change.type !== 'prescription');
    const newPatients = ofType(all, 'patient');
    if (newPatients.length > 0) await lockNewPatients(tx);
    // Before any of them is registered, so that they are not compared with each other.
    const alike = await findLookAlikes(tx, link.actor, newPatients);
    const numbers = patientNumbers(alike);
    if (numbers.some((patientNo) => !draft.lookAlikes.includes(patientNo))) {
      throw new ToolRefusal(
        'A patient who looks like one of these was registered in the meantime. Call prepare again.'
      );
    }
    if (numbers.length > 0 && !addLookAlikes) {
      const shown = patientNumbers(firstLookAlikes(alike)).join(', ');
      throw new ToolRefusal(
        `New patients in this draft look like patients already registered (${shown}). Tell the person these patient numbers and ask whether to add them all the same. Only after a yes, call save again with addLookAlikes: true.`
      );
    }
    const applied = await refusedAs(NOT_SAVED, () =>
      applyChanges(tx, link.actor, { draftId, supplier, changes: others, people })
    );
    const since = applied.stock.find(
      ({ position, isKnownBatch }) => isKnownBatch && newBatches.includes(position)
    );
    if (since) {
      throw new ToolRefusal(
        `Change ${since.position} (${onOneLine(since.name)}): this batch was added in the meantime. Call prepare again.`
      );
    }
    const result = savedResult(
      applied,
      await keepPhotos(tx, link.actor, draftId, content)
    );
    await finishDraft(tx, draftId, result);
    return answer(result.text, result.structured);
  });
}

function assertAreas(
  { areas, actor }: OpenedLink,
  { changes, billPhotos }: DraftContent
): void {
  const needed = changes.map(({ type }) => AREA_OF[type]);
  if (billPhotos) needed.push('stock');
  const lacking = needed.find((area) => !areas.includes(area));
  if (!lacking) return;
  if (moreAreas(actor).includes(lacking)) {
    throw new ToolRefusal(
      `This link cannot do that yet: ${AREA_WORDS[lacking]}. The owner can allow it in Settings, Assistants.`
    );
  }
  throw new ToolRefusal(
    `This link cannot add ${AREA_WORDS[lacking]}: ${actor.name} may not do that in the app.`
  );
}

/** Says after the reason what it means for the rest of the changes. */
async function refusedAs<Result>(
  outcome: string,
  work: () => Promise<Result>
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof ChangeRefused)) throw error;
    throw new ToolRefusal(onOneLine(`${error.message} ${outcome}`));
  }
}

/** The rules of the services are only known by running them, so this does, and undoes it. */
async function tryOut<Result>(
  db: Db,
  work: (tx: Db) => Promise<Result>
): Promise<Result> {
  class RolledBack extends Error {
    constructor(readonly result: Result) {
      super();
    }
  }
  try {
    return await db.transaction(async (tx) => {
      throw new RolledBack(await work(tx));
    });
  } catch (error) {
    if (error instanceof RolledBack) return error.result;
    throw error;
  }
}

/** Not of patient details: "this is already so" would confirm a guessed phone number. */
function assertChangesSomething(applied: Applied): void {
  const { medicines, doctors, prices, daysOff } = applied;
  const idle =
    [...medicines, ...doctors, ...prices].find(({ words }) => !words) ??
    daysOff.find(
      ({ position }) =>
        !daysOff.some((other) => other.position === position && other.isChanged)
    );
  if (idle) throw new ChangeRefused(`Change ${idle.position}: this is already so.`);
}

/** What can be said about new patients without comparing them with those registered. */
async function checkPeople(people: Numbered<'patient'>[]): Promise<void> {
  if (people.length > PATIENTS_PER_DRAFT) {
    throw new ChangeRefused(
      `At most ${PATIENTS_PER_DRAFT} new patients fit in one prepare.`
    );
  }
  const positions = new Map<string, number>();
  for (const { position, change } of people) {
    await forChange(position, change.name, () => {
      checkPatient(patientInput(change));
      // The name as `findDuplicates` compares it.
      const name = change.name.toLowerCase().replace(/\s/g, '');
      const key = JSON.stringify([name, change.sex]);
      const earlier = positions.get(key);
      if (earlier !== undefined) {
        throw new ValidationError(
          `Change ${earlier} has the same name and sex. If they are two people, prepare and save them one after the other.`
        );
      }
      positions.set(key, position);
    });
  }
}

// Photos

/** The ids of all photos that a call names. */
const photosOf = ({ changes, billPhotos = [] }: DraftContent): string[] => [
  ...billPhotos,
  ...changes.flatMap((change) => (change.type === 'prescription' ? change.photos : [])),
];

function assertPhotosFit(content: DraftContent): void {
  const { changes, billPhotos } = content;
  if (billPhotos && !changes.some(({ type }) => type === 'stock')) {
    throw new ToolRefusal(
      `billPhotos go with stock changes in the same prepare. ${NOT_PREPARED}`
    );
  }
  const ids = photosOf(content);
  if (new Set(ids).size < ids.length) {
    throw new ToolRefusal(
      `A photo is named twice. Name each photo once. ${NOT_PREPARED}`
    );
  }
}

/** What can be said about prescriptions without looking for the patient. */
async function checkPrescriptions(
  prescriptions: Numbered<'prescription'>[]
): Promise<void> {
  if (prescriptions.length > PRESCRIPTIONS_PER_DRAFT) {
    throw new ChangeRefused(
      `At most ${PRESCRIPTIONS_PER_DRAFT} prescriptions fit in one prepare.`
    );
  }
  const today = istDate();
  for (const { position, change } of prescriptions) {
    const { writtenOn = today } = change;
    await forChange(position, 'prescription', () => {
      if (isPrescriptionDay(writtenOn)) return;
      throw new ValidationError('The date must be a day up to today, as YYYY-MM-DD.');
    });
  }
}

/** All photos of the draft stay for as long as it can be saved, or it is refused. */
async function holdAllPhotos(
  tx: Db,
  link: OpenedLink,
  draftId: string,
  content: DraftContent,
  now: Date
): Promise<void> {
  const ids = photosOf(content);
  if (ids.length === 0) return;
  await lockLink(tx, link);
  const missing = new Set(await holdPhotos(tx, link, draftId, ids, draftEnd(now), now));
  const why = `a photo is not there. An upload is kept for ${PHOTO_PENDING_MINUTES} minutes and belongs to the link that sent it. Upload it again.`;
  if (content.billPhotos?.some((id) => missing.has(id))) {
    throw new ChangeRefused(`billPhotos: ${why}`);
  }
  for (const { position, change } of ofType(numbered(content.changes), 'prescription')) {
    if (!change.photos.some((id) => missing.has(id))) continue;
    throw new ChangeRefused(`Change ${position} (prescription): ${why}`);
  }
}

async function findPrescriptions(
  db: Db,
  actor: Actor,
  prescriptions: Numbered<'prescription'>[]
): Promise<FoundPrescription[]> {
  const found: FoundPrescription[] = [];
  for (const { position, change } of prescriptions) {
    const { patientNo, photos, writtenOn = istDate() } = change;
    const patient = await forChange(position, 'prescription', async () => {
      const patient = await patientByNumber(db, actor, patientNo);
      // Kept in one draft, the two would show as one with its pages mixed.
      const earlier = found.find(
        (other) => other.patientId === patient.id && other.writtenOn === writtenOn
      );
      if (earlier) {
        throw new ValidationError(
          `Change ${earlier.position} has the same patient and date. Put the pages of one prescription together, or prepare and save them one after the other.`
        );
      }
      return patient;
    });
    found.push({
      ...{ position, writtenOn, photos },
      ...{ patientId: patient.id, patientNo: patient.uhid, patientName: patient.name },
    });
  }
  return found;
}

/** How many photos a save kept, and for which patient numbers. */
type KeptPhotos = {
  billPhotos: number;
  prescriptions: { patientNo: string; photos: number }[];
};

async function keepPhotos(
  tx: Db,
  actor: Actor,
  draftId: string,
  { changes, billPhotos = [], prescriptions }: StoredDraft
): Promise<KeptPhotos> {
  const gone = `A photo of this draft is no longer there. Upload it again and call prepare again. ${NOT_SAVED}`;
  if (billPhotos.length > 0) {
    const isKept = await keepBillPhotos(tx, actor, { draftId, ids: billPhotos });
    if (!isKept) throw new ToolRefusal(gone);
  }
  const kept: KeptPhotos['prescriptions'] = [];
  for (const [index, { change }] of ofType(numbered(changes), 'prescription').entries()) {
    const { patientId, patientNo, writtenOn } = prescriptions[index]!;
    const ids = change.photos;
    const page = { draftId, patientId, writtenOn, ids };
    if (!(await keepPrescription(tx, actor, page))) throw new ToolRefusal(gone);
    kept.push({ patientNo, photos: ids.length });
  }
  return { billPhotos: billPhotos.length, prescriptions: kept };
}

// New patients

/** Patient numbers by the position of the new patient who looks like them. */
type LookAlikes = Map<number, string[]>;

async function findLookAlikes(
  db: Db,
  actor: Actor,
  people: Numbered<'patient'>[]
): Promise<LookAlikes> {
  const alike: LookAlikes = new Map();
  for (const { position, change } of people) {
    const found = await findDuplicates(db, actor, patientInput(change));
    if (found.length === 0) continue;
    alike.set(
      position,
      found.map(({ uhid }) => uhid)
    );
  }
  return alike;
}

const firstLookAlikes = (alike: LookAlikes): LookAlikes =>
  new Map(
    [...alike].map(([position, found]) => [position, found.slice(0, LOOK_ALIKES_SHOWN)])
  );

const patientNumbers = (alike: LookAlikes): string[] => [
  ...new Set([...alike.values()].flat()),
];

/** Of patients the number only: it is kept with the draft. */
function savedResult(
  applied: Applied,
  { billPhotos, prescriptions }: KeptPhotos
): SavedResult {
  const { stock, medicines, doctors, prices, patients } = applied;
  const visits = visitsResult(applied);
  const newWithStock = stock
    .filter(({ newMedicine }) => newMedicine !== null)
    .map(({ name, added }) => ({ name, id: added.medicineId }));
  const withId = (entries: { name: string; id: number }[]) =>
    entries.map(({ name, id }) => `${name} (id ${id})`);
  const added = (done: Done[]) => withId(done.filter(({ isNew }) => isNew));
  const changed = (done: Done[]) => withId(done.filter(({ isNew }) => !isNew));
  const lines: [string, string[]][] = [
    [
      'Stock added',
      stock.map(
        ({ added: { medicineId, medicineName, batchNo, units, unit } }) =>
          `${medicineName} (id ${medicineId}) batch ${batchNo}, ${countUnits(units, unit)}`
      ),
    ],
    ['New medicines', [...withId(newWithStock), ...added(medicines)]],
    ['Medicines changed', changed(medicines)],
    ['Doctors added', added(doctors)],
    ['Doctors changed', changed(doctors)],
    ['Prices added', added(prices)],
    ['Prices changed', changed(prices)],
    [
      'New patients, in the order of the draft',
      patients.map(({ patientNo }) => patientNo),
    ],
    ["Photos of the supplier's bill kept", billPhotos > 0 ? [String(billPhotos)] : []],
    [
      'Prescriptions kept',
      prescriptions.map(
        ({ patientNo, photos }) => `${patientNo} (${count(photos, 'photo')})`
      ),
    ],
    ...visits.lines,
  ];
  const text = inLines([
    'Saved.',
    ...lines
      .filter(([, entries]) => entries.length > 0)
      .map(([title, entries]) => `${title}: ${entries.join('; ')}`),
  ]);
  const idsOf = (entries: { id: number }[]) => [...new Set(entries.map(({ id }) => id))];
  return {
    text,
    structured: {
      saved: true,
      stock: stock.map(
        ({ added: { medicineId, medicineName, batchNo, units, unit } }) => ({
          ...{ medicineId, name: medicineName, batchNo, unitsAdded: units, unit },
        })
      ),
      medicineIds: idsOf([...newWithStock, ...medicines]),
      doctorIds: idsOf(doctors),
      priceIds: idsOf(prices),
      patients: patients.map(({ patientNo }) => ({ patientNo })),
      billPhotos,
      prescriptions,
      ...visits.structured,
    },
  };
}
