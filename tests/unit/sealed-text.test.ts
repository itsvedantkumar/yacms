import { beforeEach, expect, test, vi } from 'vitest';
import { openText, sealText } from '@/auth/sealed-text';

const session = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => (session.token === undefined ? undefined : { value: session.token }),
  }),
}));

beforeEach(() => {
  session.token = 'one-sign-in';
});

test('the same sign-in reads back what it sealed, in any script', async () => {
  for (const text of ['Asha Example', '9800000001', 'आशा उदाहरण']) {
    const sealed = await sealText(text);
    expect(sealed).toMatch(/^[\w-]+$/);
    expect(Buffer.from(sealed, 'base64url').includes(text)).toBe(false);
    expect(await openText(sealed)).toBe(text);
  }
});

test('the same text never looks the same, so nobody can compare two', async () => {
  expect(await sealText('Asha Example')).not.toBe(await sealText('Asha Example'));
});

test('another sign-in, nobody, and a changed or made-up address get nothing', async () => {
  const sealed = await sealText('Asha Example');
  const changed = `${sealed.slice(0, -2)}${sealed.endsWith('AA') ? 'BB' : 'AA'}`;
  for (const made of [changed, sealed.slice(0, 20), 'Asha', '', undefined, [sealed]]) {
    expect(await openText(made)).toBe('');
  }
  session.token = 'another-sign-in';
  expect(await openText(sealed)).toBe('');
  session.token = undefined;
  expect(await openText(sealed)).toBe('');
  await expect(sealText('Asha Example')).rejects.toThrow('Nobody is signed in');
});
