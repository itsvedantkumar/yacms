import { expect, test, vi } from 'vitest';
import { clientInfo } from '@/auth/client-info';

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock('next/headers', () => ({ headers: async () => request.headers }));

test.each([
  [{ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }, '1.1.1.1'],
  [{ 'x-forwarded-for': '2.2.2.2, 3.3.3.3' }, '2.2.2.2'],
  [{}, 'local'],
])('address from %o is %s', async (headers, ip) => {
  request.headers = new Headers(headers);
  expect(await clientInfo()).toEqual({ ip, userAgent: '' });
});
