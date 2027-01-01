import { execFileSync, spawnSync } from 'node:child_process';

type Options = {
  env?: Record<string, string | undefined>;
  root?: string;
  /** Where pull requests are fetched from; GitHub by default. */
  remote?: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
};

type Status = {
  context: string;
  state: string;
  description: string;
  creator: { login: string };
};

/**
 * The commit on whose pull request Vercel already checked exactly these files, for a
 * release that would only check them again. Null whenever that is not certain.
 */
export async function alreadyChecked({
  env = process.env,
  root = process.cwd(),
  remote,
  fetch = globalThis.fetch,
}: Options = {}): Promise<string | null> {
  const owner = env.VERCEL_GIT_REPO_OWNER;
  const slug = env.VERCEL_GIT_REPO_SLUG;
  if (env.VERCEL_ENV !== 'production' || !owner || !slug) return null;

  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 30_000,
    }).trim();

  // Any error means "not certain", on purpose: then the checks run. A private copy always
  // ends here, because GitHub does not show it without a login.
  try {
    const title = git('log', '-1', '--format=%s');
    const number = [...title.matchAll(/#(\d+)/g)].at(-1)?.[1];
    if (!number || git('status', '--porcelain')) return null;

    const from = remote ?? `https://github.com/${owner}/${slug}.git`;
    git('fetch', '--quiet', '--depth=1', from, `refs/pull/${number}/head`);
    const [files, checkedFiles, head] = git(
      ...['rev-parse', 'HEAD^{tree}', 'FETCH_HEAD^{tree}', 'FETCH_HEAD']
    ).split('\n');
    if (files !== checkedFiles) return null;

    const response = await fetch(
      `https://api.github.com/repos/${owner}/${slug}/commits/${head}/statuses`,
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!response.ok) return null;
    // Newest first.
    const statuses = (await response.json()) as Status[];
    const latest = statuses.find(
      ({ context, creator }) => context === 'Vercel' && creator.login === 'vercel[bot]'
    );
    const passed =
      latest?.state === 'success' && latest.description === 'Deployment has completed';
    return passed ? head! : null;
  } catch {
    return null;
  }
}

if (import.meta.main) {
  const head = await alreadyChecked();
  if (head) {
    console.log(`verify: skipped, these files passed on the pull request (${head})`);
  } else {
    process.exitCode =
      spawnSync('npm', ['run', 'check'], { stdio: 'inherit' }).status ?? 1;
  }
}
