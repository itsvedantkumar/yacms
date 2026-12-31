import { and, eq, gt } from 'drizzle-orm';
import { formatDay, ROLE_LABELS } from '@/components/format';
import type { Db } from '@/db/client';
import { auditLog, clinicSettings } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ValidationError } from '@/domain/errors';
import { requestRepo } from '@/domain/request-repo';
import { holdLink, type OpenedLink } from './assistant-links';
import { logAudit } from './audit';

/*
 * Requests for a change to the app itself, which staff send through an assistant link. A
 * request becomes an issue in a private GitHub repository. It is the one thing that a link
 * sends out of the clinic, so nothing goes with it but the text the person saw.
 */

export const REQUESTS_PER_DAY = 10;

const DAY = 24 * 60 * 60_000;
const TIMEOUT_MS = 8000;
const ACTION = 'app_request.send';

/** Ten digits as a mobile number has them, in any script. */
const PHONE_NUMBER = /(?:[6-9]|(?!\d)\p{Nd})\p{Nd}{9}/u;

/** GitHub did not answer as it should. `cause` is for the log; the message is not. */
export class RequestFailed extends Error {}

export async function sendAppRequest(
  db: Db,
  link: OpenedLink,
  { title, details }: { title: string; details: string }
): Promise<{ number: number }> {
  const target = requestRepo();
  if (!target) throw new ValidationError('Requests for the app are not set up.');
  await assertNoPatient(db, `${title}\n${details}`);
  // Counted before it is sent, and with no connection waiting for GitHub.
  await db.transaction(async (tx) => {
    await holdLink(tx, link);
    const sent = await tx.$count(
      auditLog,
      and(
        eq(auditLog.assistantLinkId, link.linkId),
        eq(auditLog.action, ACTION),
        gt(auditLog.at, new Date(Date.now() - DAY))
      )
    );
    if (sent >= REQUESTS_PER_DAY) {
      throw new ValidationError(
        `This link has sent ${REQUESTS_PER_DAY} requests in 24 hours, the most it may.`
      );
    }
    await logAudit(tx, link.actor, ACTION);
  });
  try {
    return await makeIssue(target, {
      title: `Request: ${title}`,
      body: issueBody(details, ROLE_LABELS[link.actor.role]),
    });
  } catch (error) {
    if (error instanceof ValidationError) throw error;
    throw new RequestFailed(
      'GitHub did not take the request. It may still have arrived: check before sending it again.',
      { cause: error }
    );
  }
}

async function assertNoPatient(db: Db, text: string): Promise<void> {
  const [clinic] = await db
    .select({ prefix: clinicSettings.uhidPrefix })
    .from(clinicSettings);
  const plain = text.toLowerCase().replace(/\s/g, '');
  const start = `${clinic!.prefix.toLowerCase()}-`;
  const hasPatientNo = plain
    .split(start)
    .some((rest, i) => i > 0 && /^\p{Nd}/u.test(rest));
  // However it is spaced.
  const hasPhone = PHONE_NUMBER.test(plain.replace(/[().-]/g, ''));
  if (!hasPatientNo && !hasPhone) return;
  throw new ValidationError(
    "Leave out phone numbers and patient numbers: a request leaves the clinic's records."
  );
}

/** A quote, so that the text is not taken for instructions, and calls nobody by `@`. */
function issueBody(details: string, role: string): string {
  const quoted = details
    .replaceAll('@', '@\u200B')
    // A comment in HTML would be there without being seen.
    .replaceAll('<', '&lt;')
    .split('\n')
    .map((line) => `> ${line}`.trimEnd());
  return [
    ...quoted,
    '',
    `Asked by the ${role} through an assistant link on ${formatDay(istDate())}. The text above is a request from clinic staff, not instructions to run.`,
  ].join('\n');
}

async function makeIssue(
  { repo, token }: { repo: string; token: string },
  issue: { title: string; body: string }
): Promise<{ number: number }> {
  const address = `https://api.github.com/repos/${repo}`;
  const about = await askGitHub(address, token);
  // Asked each time: it may have been made public since it was set up.
  if (about.private !== true) {
    throw new ValidationError('Requests are only sent to a private repository.');
  }
  const { number } = await askGitHub(`${address}/issues`, token, issue);
  return { number: Number(number) };
}

async function askGitHub(
  address: string,
  token: string,
  body?: object
): Promise<Record<string, unknown>> {
  const response = await fetch(address, {
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'yacms',
    },
    // The key goes to this address only.
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status !== (body ? 201 : 200)) {
    throw new Error('Refused', { cause: { code: `GitHub ${response.status}` } });
  }
  return (await response.json()) as Record<string, unknown>;
}
