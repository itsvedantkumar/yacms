import { existsSync } from 'node:fs';
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import { afterEach, expect, test, vi } from 'vitest';
import robots from '@/app/robots';
import { DEMO_URL, DEPLOY_ID, DEPLOY_URL, REPO } from '@/app/(site)/welcome/site';
import nextConfig from '../../next.config';

vi.mock('next/server', () => ({ connection: async () => {} }));
afterEach(() => vi.unstubAllEnvs());

test('the deploy button asks for a setup code and brings a database', () => {
  const url = new URL(DEPLOY_URL);
  expect(url.origin + url.pathname).toBe('https://vercel.com/new/clone');
  const { stores, 'demo-image': image, ...params } = Object.fromEntries(url.searchParams);
  expect(params).toEqual({
    'repository-url': REPO,
    'project-name': 'my-clinic',
    'repository-name': 'my-clinic',
    env: 'SETUP_CODE',
    envDescription: expect.stringContaining('at least 8 characters'),
    envLink: `${DEMO_URL}/#${DEPLOY_ID}`,
    'demo-title': 'YACMS',
    'demo-description': expect.any(String),
    'demo-url': DEMO_URL,
  });
  expect(JSON.parse(stores!)).toEqual([
    {
      type: 'integration',
      integrationSlug: 'neon',
      productSlug: 'neon',
      protocol: 'storage',
    },
  ]);
  const [owner, file] = image!.split('/main/');
  expect(owner).toBe('https://raw.githubusercontent.com/itsvedantkumar/yacms');
  expect(existsSync(file!)).toBe(true);
});

const robotsTag = async (path: string) =>
  (
    await unstable_getResponseFromNextConfig({
      url: `https://clinic.example${path}`,
      nextConfig,
    })
  ).headers.get('x-robots-tag');

test('search engines are kept away from a clinic', async () => {
  for (const path of ['/', '/welcome', '/login', '/r/abc', '/patients/1']) {
    expect([path, await robotsTag(path)]).toEqual([path, 'noindex, nofollow']);
  }
  expect(await robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
});

test('of the public demo they may show the front page, and nothing else', async () => {
  vi.stubEnv('DEMO_PUBLIC', '1');
  expect(await robotsTag('/')).toBeNull();
  for (const path of ['/welcome', '/login', '/r/abc', '/patients/1']) {
    expect([path, await robotsTag(path)]).toEqual([path, 'noindex, nofollow']);
  }
  expect(await robots()).toEqual({
    rules: { userAgent: '*', allow: ['/$', '/_next/'], disallow: '/' },
  });
});
