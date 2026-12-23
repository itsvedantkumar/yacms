import { headers } from 'next/headers';
import type { Client } from './session';

export async function clientInfo(): Promise<Client> {
  const list = await headers();
  const forwarded = list.get('x-forwarded-for')?.split(',')[0].trim();
  return {
    ip: list.get('x-real-ip') || forwarded || 'local',
    userAgent: (list.get('user-agent') ?? '').slice(0, 300),
  };
}
