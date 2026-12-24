import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import security from 'eslint-plugin-security';
import noDrift from './eslint-rules/no-drift.mjs';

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
  {
    // Where there are class names. Elsewhere `[::1]` is an address and not a style.
    files: ['src/{app,components}/**/*.{ts,tsx}'],
    plugins: { style: { rules: { 'no-drift': noDrift } } },
    rules: { 'style/no-drift': 'error' },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/components/icon.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['lucide-react', 'lucide-react/*'],
              message:
                'Add the icon to src/components/icon.tsx and use <Icon name="…" />.',
            },
          ],
        },
      ],
    },
  },
];

export default config;
