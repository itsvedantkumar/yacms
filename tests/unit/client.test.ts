import { afterEach, expect, test, vi } from 'vitest';
import { getDb } from '@/db/client';

afterEach(() => vi.unstubAllEnvs());

test('production without a database address fails instead of using a local file', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('PGLITE_DIR', '');
  await expect(getDb()).rejects.toThrow('DATABASE_URL is not set');
});
