import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { isPublicDemo } from '@/domain/demo';

/** Search engines see nothing of a clinic, and of the public demo only the front page. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  // `$` ends the address. The second is what the front page is made of: its pictures too.
  const allow = isPublicDemo() ? ['/$', '/_next/'] : undefined;
  return { rules: { userAgent: '*', allow, disallow: '/' } };
}
