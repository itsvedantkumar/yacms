import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { stableKey } from '../../scripts/build';

const URL_A = 'postgres://clinic:secret-a@db.example/clinic';
const URL_B = 'postgres://clinic:secret-b@db.example/clinic';

let bin: string;
beforeAll(async () => {
  bin = await mkdtemp(path.join(tmpdir(), 'clinic-build-'));
});
afterAll(() => rm(bin, { recursive: true, force: true }));

/** Runs the script with a shell script in the place of `next`. */
async function build(next: string, env: Record<string, string> = {}) {
  await writeFile(path.join(bin, 'next'), `#!/bin/sh\n${next}\n`, { mode: 0o755 });
  return spawn(process.execPath, ['--import', 'tsx', 'scripts/build.ts'], {
    env: {
      ...process.env,
      NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: '',
      ...env,
      PATH: `${bin}:${process.env.PATH}`,
    },
  });
}

async function resultOf(child: ChildProcess) {
  const [stdout, stderr, [status]] = await Promise.all([
    text(child.stdout!),
    text(child.stderr!),
    once(child, 'exit'),
  ]);
  return { stdout, stderr, status };
}

const PRINT = 'echo "$1 key=$NEXT_SERVER_ACTIONS_ENCRYPTION_KEY"';

test('the key is 32 bytes and changes only with the database address', () => {
  expect(Buffer.from(stableKey(URL_A), 'base64')).toHaveLength(32);
  expect(stableKey(URL_A)).toBe(stableKey(URL_A));
  expect(stableKey(URL_A)).not.toBe(stableKey(URL_B));
  // Changing how it is made would cost every clinic one reload: only on purpose.
  expect(stableKey(URL_A)).toBe('MmzW/4Ax/PvGBdeWQ6HS6wcOWnHsCWbnyl1a0mKTogM=');
});

test.each([
  ['comes from the database address', { DATABASE_URL: URL_A }, stableKey(URL_A)],
  [
    'set by hand wins',
    { DATABASE_URL: URL_A, NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: 'by-hand' },
    'by-hand',
  ],
  ['is left to Next.js without a database', { DATABASE_URL: '' }, ''],
])('the key %s, and the script itself prints nothing', async (_name, env, key) => {
  const { stdout, stderr, status } = await resultOf(await build(PRINT, env));
  expect({ stdout, stderr, status }).toEqual({
    stdout: `build key=${key}\n`,
    stderr: '',
    status: 0,
  });
});

test('a failed build fails', async () => {
  expect(await resultOf(await build('exit 7'))).toMatchObject({ status: 7 });
});

test('a build that is stopped passes the signal on', async () => {
  const child = await build(
    'trap "echo stopped; exit 3" TERM; echo ready; while :; do sleep 0.1; done'
  );
  const result = resultOf(child);
  await once(child.stdout!, 'data');
  child.kill('SIGTERM');
  expect(await result).toMatchObject({ status: 3, stdout: 'ready\nstopped\n' });
});

test('a build killed from outside does not count as done', async () => {
  expect(await resultOf(await build('kill -KILL $$'))).toMatchObject({ status: 137 });
});
