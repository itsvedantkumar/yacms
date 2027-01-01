import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/services/**/*.test.ts'],
    globalSetup: ['tests/helpers/global-setup.ts'],
    setupFiles: ['tests/helpers/setup.ts'],
    // Vitest leaves one core free. Vercel's build machine has two, so it would run one
    // file at a time there.
    maxWorkers: Math.max(2, availableParallelism() - 1),
    pool: 'threads',
    // Hashing passwords is slow on purpose, and on that machine two files share the time.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
