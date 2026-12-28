import { randomUUID } from 'node:crypto';
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { type Db, getDb } from '@/db/client';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from '@/domain/errors';
import { OUTDATED_PAGE } from '@/domain/outdated-page';
import { type Actor, assertCan, type Permission } from './permissions';
import { requireUser } from './session';

/** What a form shows after an action. `data` is whatever the handler returned in it. */
export type ActionState<Data = unknown> = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** The app was updated while the page was open: only a reload helps. */
  isOutdated?: boolean;
  data?: Data;
};

type AuthedAction<Schema extends z.ZodType, Data> = {
  (previous: ActionState, input: FormData | z.input<Schema>): Promise<ActionState<Data>>;
  __authed: true;
};

type Handler<Schema extends z.ZodType, Data> = (context: {
  db: Db;
  actor: Actor;
  input: z.output<Schema>;
}) => Promise<{ message?: string; data?: Data } | void>;

/**
 * Builds every server action except signing in and setup. In an `actions.ts` with 'use server':
 *
 *   export const savePatient = authedAction('patient.create', schema,
 *     async ({ db, actor, input }) => {
 *       const { id } = await createPatient(db, actor, input);
 *       redirect(`/patients/${id}`); // or return { message: 'Saved.', data: { id } }
 *     });
 *
 * Always call it the way `useActionState` does, `(previousState, input)`:
 *
 *   const [state, submit, isPending] = useActionState(savePatient, { ok: false });
 *   <form action={submit}>                      // flat form, one value per name
 *   startTransition(() => submit({ lines }))    // lists and nested values: an object
 *
 * React empties uncontrolled fields after `<form action>`, even when the action fails:
 * keep in `useState` what the user should not have to type again.
 *
 * Give every rule in the schema a message in plain words. Nested problems are keyed by
 * path, for example `lines.0.qty`. Errors from `src/domain/errors.ts` are shown as they
 * are, any other error as a general message.
 *
 * What a form may leave out, such as a patient nobody chose yet, needs a message of its
 * own or `optional()`: without one, a missing value means a page from before an update.
 * `refresh()` loads such a page again, so an action whose answer is shown only once
 * leaves that to the window it is shown in.
 *
 * 'own-account' instead of a permission means any signed-in user, even one who still
 * has a temporary password. It is only for changing the own password and signing out.
 */
export function authedAction<Schema extends z.ZodType, Data = undefined>(
  permission: Permission | 'own-account',
  schema: Schema,
  handler: Handler<Schema, Data>
): AuthedAction<Schema, Data> {
  const isOwnAccount = permission === 'own-account';

  async function action(
    _previous: ActionState,
    input: FormData | z.input<Schema>
  ): Promise<ActionState<Data>> {
    try {
      const actor = await requireUser({ allowTemporaryPassword: isOwnAccount });
      if (!isOwnAccount) assertCan(actor, permission);

      const raw = input instanceof FormData ? Object.fromEntries(input) : input;
      const parsed = schema.safeParse(raw, { error: () => NO_WORDS });
      if (!parsed.success) {
        const isOld = parsed.error.issues.some((issue) => isNotSent(issue, raw));
        return isOld ? OUTDATED_PAGE : inputErrors(parsed.error);
      }

      const result = await handler({ db: await getDb(), actor, input: parsed.data });
      return { ok: true, ...result };
    } catch (error) {
      return failedState(error, permission);
    }
  }
  return Object.assign(action, { __authed: true as const });
}

/** For a problem that the schema has no message for. */
const NO_WORDS = 'Please check this.';

/** Nothing arrived for it, though no form of this version leaves it out. */
function isNotSent({ message, path }: z.core.$ZodIssue, raw: unknown): boolean {
  if (message !== NO_WORDS) return false;
  const value = path.reduce(
    (parent, key) => (parent as Record<PropertyKey, unknown> | undefined)?.[key],
    raw
  );
  return value === undefined;
}

/** Marks every field that has a problem. */
export function inputErrors(error: z.ZodError): ActionState<never> {
  const fieldErrors: Record<string, string> = {};
  // Hidden while a field is marked (globals.css), so it is read once that one is corrected.
  let message = 'Not saved yet. Check the form and save it again.';
  for (const issue of error.issues) {
    if (issue.path.length === 0) message = issue.message;
    else fieldErrors[issue.path.join('.')] ??= issue.message;
  }
  return { ok: false, message, fieldErrors };
}

/** Turns an error into what the user may see. `redirect()` and the like pass through. */
export function failedState(error: unknown, where: string): ActionState<never> {
  unstable_rethrow(error);
  if (error instanceof ValidationError && error.field) {
    const { field, message } = error;
    return { ok: false, message, fieldErrors: { [field]: message } };
  }
  if (
    error instanceof ValidationError ||
    error instanceof ForbiddenError ||
    error instanceof NotFoundError ||
    error instanceof ConflictError ||
    error instanceof UnauthenticatedError
  ) {
    return { ok: false, message: error.message };
  }
  logUnexpected(error, where);
  return {
    ok: false,
    message: 'Something went wrong. Nothing was saved. Please try again.',
  };
}

/** Leaves out the error's own text: a database error quotes the values it was given. */
export function logUnexpected(error: unknown, where: string) {
  const { name, stack, cause } = error instanceof Error ? error : new Error();
  const { code, constraint } = (cause ?? {}) as { code?: string; constraint?: string };
  const frames = stack?.split('\n').filter((line) => /^ {4}at /.test(line));
  console.error('Request failed', {
    errorId: randomUUID(),
    where,
    name,
    code,
    constraint,
    frames,
  });
}
