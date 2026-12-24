import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { constants } from 'node:os';

/**
 * The key Next.js signs and encrypts server actions with. It normally makes a new one now
 * and then, and a page left open during an update must then be reloaded before it can save
 * anything. This one stays the same as long as the database address does.
 */
export function stableKey(databaseUrl: string): string {
  return createHmac('sha256', databaseUrl)
    .update('yacms server actions key v1')
    .digest('base64');
}

if (import.meta.main) build();

/** Runs `next build` as if it had been started directly. */
function build() {
  const { DATABASE_URL, NEXT_SERVER_ACTIONS_ENCRYPTION_KEY } = process.env;
  const env = { ...process.env };
  if (DATABASE_URL && !NEXT_SERVER_ACTIONS_ENCRYPTION_KEY) {
    env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY = stableKey(DATABASE_URL);
  }
  // Before the start: a signal in between would stop this script and leave the build running.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, () => next.kill(signal));
  }
  const next = spawn('next', ['build'], { stdio: 'inherit', env });
  next.on('exit', (code, signal) => {
    process.exitCode = code ?? 128 + constants.signals[signal!];
  });
}
