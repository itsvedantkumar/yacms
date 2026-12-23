import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import security from 'eslint-plugin-security';

const config = [
  {
    ignores: [
      '.next/**',
      '.vercel/**',
      '.data/**',
      'node_modules/**',
      'next-env.d.ts',
      'playwright-report/**',
      'test-results/**',
      'artifacts/**',
    ],
  },
  ...nextVitals,
  ...nextTs,
  {
    ...security.configs.recommended,
    rules: {
      ...security.configs.recommended.rules,
      // Fires on every `obj[key]` lookup, which drowns out real findings.
      'security/detect-object-injection': 'off',
    },
  },
  {
    // Paths here come from the developer or the build, never from a user.
    files: ['scripts/**', 'tests/**'],
    rules: { 'security/detect-non-literal-fs-filename': 'off' },
  },
];

export default config;
