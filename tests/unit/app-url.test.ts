import { afterEach, expect, test, vi } from 'vitest';
import { appUrl } from '@/domain/app-url';

afterEach(() => vi.unstubAllEnvs());

const VERCEL = {
  VERCEL_PROJECT_PRODUCTION_URL: 'my-clinic.vercel.app',
  VERCEL_URL: 'my-clinic-abc123.vercel.app',
};

test.each([
  [
    'the address set by hand wins',
    { ...VERCEL, VERCEL_ENV: 'production', APP_URL: 'https://clinic.example' },
    'https://clinic.example',
  ],
  [
    'the live site has the address of the project',
    { ...VERCEL, VERCEL_ENV: 'production' },
    'https://my-clinic.vercel.app',
  ],
  [
    'a preview has its own',
    { ...VERCEL, VERCEL_ENV: 'preview' },
    'https://my-clinic-abc123.vercel.app',
  ],
  [
    'a live site without a project address has that of the deployment',
    { VERCEL_ENV: 'production', VERCEL_URL: VERCEL.VERCEL_URL },
    'https://my-clinic-abc123.vercel.app',
  ],
  ['elsewhere it is this computer', {}, 'http://localhost:3000'],
])('%s', (_name, env, expected) => {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  expect(appUrl()).toBe(expected);
});
