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

test.each([
  'http://clinic.example',
  'HTTP://clinic.example',
  'clinic.example',
  'https://clinic.example',
])('on the internet %s counts as https', (typed) => {
  vi.stubEnv('APP_URL', typed);
  expect(appUrl()).toBe('https://clinic.example');
});

test.each([
  ['http://203.0.113.5', 'https://203.0.113.5'],
  ['http://10.example.com', 'https://10.example.com'],
  ['http://localhost.example.com', 'https://localhost.example.com'],
  ['http://172.32.0.1:3000', 'https://172.32.0.1:3000'],
  ['http://100.63.0.1', 'https://100.63.0.1'],
  ['http://100.128.0.1', 'https://100.128.0.1'],
  ['http://clinic.local.example.com', 'https://clinic.local.example.com'],
  ['http://[2001:db8::1]:3000', 'https://[2001:db8::1]:3000'],
])('%s only looks like the own network', (typed, expected) => {
  vi.stubEnv('APP_URL', typed);
  expect(appUrl()).toBe(expected);
});

test.each([
  ['https://clinic.example/', 'https://clinic.example'],
  ['clinic.example//', 'https://clinic.example'],
  ['http://localhost:3000/', 'http://localhost:3000'],
])('%s is given without its last slash', (typed, expected) => {
  vi.stubEnv('APP_URL', typed);
  expect(appUrl()).toBe(expected);
});

// With https forced on them nobody could sign in there.
test.each([
  'http://localhost:3000',
  'http://127.0.0.1:3210',
  'http://clinic-pc:3000',
  'http://clinic-pc.local',
  'http://192.168.1.5:3000',
  'http://10.0.0.7',
  'http://172.16.0.1',
  'http://server.clinic.local',
  'http://clinic.lan:3000',
  'http://clinic.internal',
  'http://clinic.home.arpa',
  'http://100.101.102.103:3000',
  'http://169.254.10.1',
  'http://[::1]:3000',
  'http://[fd00::5]:3000',
  'http://[fe80::1]',
])('%s stays as it is', (typed) => {
  vi.stubEnv('APP_URL', typed);
  expect(appUrl()).toBe(typed);
});
