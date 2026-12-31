// Temporary: does Vercel's build machine have what verify.ts needs?
import { execSync } from 'node:child_process';
import { alreadyChecked } from './verify';

const run = (command: string) => {
  try {
    return execSync(`${command} 2>&1`, { encoding: 'utf8' }).trim();
  } catch (error) {
    return `failed: ${String(error).slice(0, 300)}`;
  }
};
console.log('probe head', run('git log -1 --format="%H %T %s"'));
console.log('probe status', run('git status --porcelain'));
console.log(
  'probe pull',
  run(
    'git fetch --depth=1 https://github.com/itsvedantkumar/yacms.git refs/pull/33/head && git rev-parse FETCH_HEAD^{tree}'
  )
);
const response = await fetch(
  'https://api.github.com/repos/itsvedantkumar/yacms/commits/9b9790c9863ff854f286203bc5dda1c061a68a6f/statuses'
);
console.log(
  'probe api',
  response.status,
  response.headers.get('x-ratelimit-remaining'),
  process.env.VERCEL_GIT_REPO_OWNER,
  process.env.VERCEL_GIT_REPO_SLUG
);
console.log('probe verify', await alreadyChecked());
