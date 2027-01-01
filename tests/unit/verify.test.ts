import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { alreadyChecked } from '../../scripts/verify';

const ENV = {
  VERCEL_ENV: 'production',
  VERCEL_GIT_REPO_OWNER: 'some-clinic',
  VERCEL_GIT_REPO_SLUG: 'app',
};
const GREEN = {
  context: 'Vercel',
  state: 'success',
  description: 'Deployment has completed',
  creator: { login: 'vercel[bot]' },
};

let dir: string;
let remote: string;
let root: string;
/** The last commit of pull request 7. */
let head: string;

const IDENTITY = ['user.name=t', 'user.email=t@example.com', 'commit.gpgsign=false'];
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', [...IDENTITY.flatMap((setting) => ['-c', setting]), ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();

function commit(cwd: string, title: string, content: string) {
  writeFileSync(path.join(cwd, 'file.txt'), content);
  git(cwd, 'add', '.');
  git(cwd, 'commit', '--quiet', '--allow-empty', '-m', title);
}

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'clinic-verify-'));
  remote = path.join(dir, 'remote');
  git(dir, 'init', '--quiet', remote);
  commit(remote, 'Work', 'checked');
  head = git(remote, 'rev-parse', 'HEAD');
  git(remote, 'update-ref', 'refs/pull/7/head', head);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

beforeEach(() => {
  root = mkdtempSync(path.join(dir, 'root-'));
  git(root, 'init', '--quiet');
  commit(root, 'Something (#7)', 'checked');
});

const answer = (body: unknown, status = 200) =>
  vi.fn<typeof globalThis.fetch>(async () => Response.json(body, { status }));

test('the same files as a pull request that passed count as checked', async () => {
  const fetch = answer([GREEN, { ...GREEN, state: 'pending' }]);
  expect(await alreadyChecked({ env: ENV, root, remote, fetch })).toBe(head);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    `https://api.github.com/repos/some-clinic/app/commits/${head}/statuses`,
  ]);
});

test.each([
  ['files that differ, as when main had moved on', 'Something (#7)', 'other'],
  ['a title without a number', 'Something', 'checked'],
  ['a number that is no pull request', 'Something (#8)', 'checked'],
  ['the last number in the title counts', 'Revert "Something (#7)" (#8)', 'checked'],
])('not checked, and nobody asked: %s', async (_name, title, content) => {
  commit(root, title, content);
  const fetch = answer([GREEN]);
  expect(await alreadyChecked({ env: ENV, root, remote, fetch })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  ['changed', 'file.txt'],
  ['new', 'new.txt'],
])(
  'not checked, and nobody asked: a %s file that is in no commit',
  async (_name, file) => {
    writeFileSync(path.join(root, file), 'unchecked');
    const fetch = answer([GREEN]);
    expect(await alreadyChecked({ env: ENV, root, remote, fetch })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  }
);

test.each([
  ['a preview', { VERCEL_ENV: 'preview' }],
  ['a computer of one’s own', { VERCEL_ENV: undefined }],
  ['no owner', { VERCEL_GIT_REPO_OWNER: undefined }],
  ['no repository', { VERCEL_GIT_REPO_SLUG: '' }],
])('not checked, and nobody asked: %s', async (_name, change) => {
  const fetch = answer([GREEN]);
  const env = { ...ENV, ...change };
  expect(await alreadyChecked({ env, root, remote, fetch })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test('not checked, and nobody asked: a folder without git', async () => {
  const fetch = answer([GREEN]);
  // `.git` that is no repository: otherwise git would look in the folders above.
  const bare = mkdtempSync(path.join(dir, 'bare-'));
  writeFileSync(path.join(bare, '.git'), 'nothing');
  expect(await alreadyChecked({ env: ENV, root: bare, remote, fetch })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  ['no status', answer([])],
  ['a failure after a success', answer([{ ...GREEN, state: 'failure' }, GREEN])],
  ['still building', answer([{ ...GREEN, state: 'pending' }, GREEN])],
  ['a status of something else', answer([{ ...GREEN, context: 'Other' }])],
  ['a status by someone else', answer([{ ...GREEN, creator: { login: 'someone' } }])],
  ['a build that was left out', answer([{ ...GREEN, description: 'Canceled' }])],
  ['a refusal', answer([GREEN], 403)],
  ['a fault at GitHub', answer([GREEN], 500)],
  ['no list', answer({ message: 'Not Found' })],
  ['no network', vi.fn(() => Promise.reject(new Error('offline')))],
])('not checked: %s', async (_name, fetch) => {
  expect(await alreadyChecked({ env: ENV, root, remote, fetch })).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([
  ['fail', 'exit 7', 7],
  ['are killed', 'kill -KILL $$', 1],
])('in doubt the script runs every check, and fails when they %s', (_name, end, code) => {
  const bin = mkdtempSync(path.join(dir, 'bin-'));
  writeFileSync(path.join(bin, 'npm'), `#!/bin/sh\necho "$@"\n${end}\n`, { mode: 0o755 });
  const { stdout, status } = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/verify.ts'],
    {
      env: { ...process.env, VERCEL_ENV: '', PATH: `${bin}:${process.env.PATH}` },
      encoding: 'utf8',
    }
  );
  expect({ stdout, status }).toEqual({ stdout: 'run check\n', status: code });
});
