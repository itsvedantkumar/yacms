import { isPublicDemo } from './demo';

/** Where requests for the app go; null when nothing is set up, and in the public demo. */
export function requestRepo(): { repo: string; token: string } | null {
  const repo = process.env.REQUESTS_GITHUB_REPO?.trim() ?? '';
  const token = process.env.REQUESTS_GITHUB_TOKEN?.trim() ?? '';
  if (isPublicDemo() || !token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  return { repo, token };
}
