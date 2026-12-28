import { redirect } from 'next/navigation';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { authedAction, type ActionState } from '@/auth/action';
import { ConflictError, ForbiddenError, ValidationError } from '@/domain/errors';

const actor = { id: 7, role: 'front_desk', name: 'Meera' } as const;
const db = { fake: 'db' };
const requireUser = vi.hoisted(() => vi.fn());
vi.mock('@/auth/session', () => ({ requireUser }));
vi.mock('@/db/client', () => ({ getDb: async () => db }));

const IDLE: ActionState = { ok: false };
const GENERIC = 'Something went wrong. Nothing was saved. Please try again.';
const schema = z.object({
  name: z.string().min(1, 'Enter the name.'),
  age: z.coerce.number().max(120),
});
const good = { name: 'Asha', age: '34' };

beforeEach(() => {
  requireUser.mockReset();
  requireUser.mockResolvedValue(actor);
});
afterEach(() => vi.restoreAllMocks());

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
const throwing = (error: unknown) =>
  authedAction('patient.create', schema, async () => {
    throw error;
  });

test('the handler gets db, actor and parsed input from a form or an object', async () => {
  const handler = vi.fn(async () => ({ message: 'Saved.', data: { id: 1 } }));
  const action = authedAction('patient.create', schema, handler);
  const saved = { ok: true, message: 'Saved.', data: { id: 1 } };
  expect(await action(IDLE, form(good))).toEqual(saved);
  expect(await action(IDLE, good)).toEqual(saved);
  const context = { db, actor, input: { name: 'Asha', age: 34 } };
  expect(handler.mock.calls).toEqual([[context], [context]]);
});

test('a handler may return nothing', async () => {
  const action = authedAction('patient.create', schema, async () => {});
  expect(await action(IDLE, good)).toEqual({ ok: true });
});

test('the function is marked', () => {
  expect(throwing(null).__authed).toBe(true);
});

test('the wrong role is refused before the input is looked at', async () => {
  const handler = vi.fn(async () => {});
  const action = authedAction('user.manage', schema, handler);
  const { message } = new ForbiddenError();
  expect(await action(IDLE, form({}))).toEqual({ ok: false, message });
  expect(handler).not.toHaveBeenCalled();
});

test('bad input gives one plain message per field', async () => {
  const state = await throwing(null)(IDLE, form({ name: '', age: '200' }));
  expect(state).toEqual({
    ok: false,
    message: 'Not saved yet. Check the form and save it again.',
    fieldErrors: { name: 'Enter the name.', age: 'Please check this.' },
  });
});

test('a page from before an update, which lacks a box, is asked to reload', async () => {
  const handler = vi.fn(async () => {});
  const nested = schema.extend({
    lines: z.array(z.object({ qty: z.string(), price: z.string() })),
  });
  const action = authedAction('patient.create', nested, handler);
  const lines = [{ qty: '1', price: '2' }];
  const outdated = {
    ok: false,
    isOutdated: true,
    message:
      'The app was updated while this page was open. Nothing was saved. Reload the page and try again.',
  };
  expect(await action(IDLE, form({ name: 'Asha' }))).toEqual(outdated);
  const old = { ...good, lines: [{ qty: '1' }] } as unknown as z.input<typeof nested>;
  expect(await action(IDLE, old)).toEqual(outdated);
  expect(handler).not.toHaveBeenCalled();
  await action(IDLE, { ...good, lines });
  expect(handler).toHaveBeenCalledOnce();
});

test('a choice nobody made is no old page', async () => {
  const choice = z.object({
    role: z.enum(['a', 'b'], { error: 'Choose one.' }).optional(),
    patientId: z.number({ error: 'Choose the patient.' }),
  });
  const action = authedAction('patient.create', choice, async () => {});
  expect(await action(IDLE, form({}))).toEqual({
    ok: false,
    message: 'Not saved yet. Check the form and save it again.',
    fieldErrors: { patientId: 'Choose the patient.' },
  });
});

test('domain errors reach the user as written', async () => {
  expect(await throwing(new ConflictError('Already done.'))(IDLE, good)).toEqual({
    ok: false,
    message: 'Already done.',
  });
  expect(await throwing(new ValidationError('Too old.', 'age'))(IDLE, good)).toEqual({
    ok: false,
    message: 'Too old.',
    fieldErrors: { age: 'Too old.' },
  });
});

test('an unexpected error is hidden and logged by id, without its text', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const secret = new Error('Failed query\nparams: Asha,9876543210', {
    cause: Object.assign(new Error('Asha'), { code: '23505', constraint: 'x_unique' }),
  });
  expect(await throwing(secret)(IDLE, good)).toEqual({ ok: false, message: GENERIC });
  const logged = JSON.stringify(log.mock.calls);
  expect(logged).toContain('errorId');
  expect(logged).toContain('23505');
  expect(logged).toContain('auth-action.test');
  expect(logged).not.toMatch(/Asha|9876543210/);
});

test('a redirect passes through, from the handler and from the login check', async () => {
  const action = authedAction('patient.create', schema, async () =>
    redirect('/patients')
  );
  await expect(action(IDLE, good)).rejects.toMatchObject({
    digest: expect.stringContaining('/patients'),
  });
  requireUser.mockImplementation(async () => redirect('/login'));
  await expect(action(IDLE, good)).rejects.toMatchObject({
    digest: expect.stringContaining('/login'),
  });
});

test('only own-account actions work with a temporary password', async () => {
  await authedAction('patient.create', schema, async () => {})(IDLE, good);
  expect(requireUser).toHaveBeenLastCalledWith({ allowTemporaryPassword: false });
  await authedAction('own-account', schema, async () => {})(IDLE, good);
  expect(requireUser).toHaveBeenLastCalledWith({ allowTemporaryPassword: true });
});
