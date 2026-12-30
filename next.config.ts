import type { NextConfig } from 'next';
import { isPublicDemo } from './src/domain/demo';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];
const noRobots = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];

const nextConfig: NextConfig = {
  // The instructions for coding agents are in AGENTS.md, not generated ones.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // The four pages of a prescription (`PAGE_BYTES`) in one request. Vercel takes 4.5 MB.
    serverActions: { bodySizeLimit: '4.2mb' },
  },
  serverExternalPackages: ['@electric-sql/pglite'],
  headers: async () => [
    { source: '/:path*', headers: securityHeaders },
    // `+` leaves out `/`, the front page of the public demo.
    { source: isPublicDemo() ? '/:path+' : '/:path*', headers: noRobots },
  ],
};

export default nextConfig;
