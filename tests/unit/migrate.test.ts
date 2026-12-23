import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

function runMigrate(vercelEnv: string) {
  return spawnSync(process.execPath, ['--import', 'tsx', 'scripts/migrate.ts'], {
    encoding: 'utf8',
    env: { ...process.env, PGLITE_DIR: '', VERCEL_ENV: vercelEnv },
  });
}

test('a preview build without a database is allowed through with a notice', () => {
  const { status, stdout } = runMigrate('preview');
  expect(stdout).toContain('skipped');
  expect(status).toBe(0);
});

test('a production build without a database stops', () => {
  const { status, stderr } = runMigrate('production');
  expect(stderr).toContain('DATABASE_URL is not set');
  expect(status).not.toBe(0);
});
