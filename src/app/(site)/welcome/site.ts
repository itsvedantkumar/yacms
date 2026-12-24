/** The addresses that the front page and the README lead to. */
export const REPO = 'https://github.com/itsvedantkumar/yacms';
export const DEMO_URL = 'https://yacms.vercel.app';
const FILES = REPO.replace('github.com', 'raw.githubusercontent.com');

/** Where the front page explains how to put it online. */
export const DEPLOY_ID = 'put-it-online';

export const DESCRIPTION =
  'Patients, OPD tokens, admissions, bills, pharmacy stock and lab work for a small Indian clinic, on a phone, tablet or computer.';

/**
 * Vercel's page to make a copy of this project with a database of its own. What each part
 * means: https://vercel.com/docs/deploy-button. The slugs are those of Neon in Vercel's
 * Marketplace.
 */
export const DEPLOY_URL = withParams('https://vercel.com/new/clone', {
  'repository-url': REPO,
  'project-name': 'my-clinic',
  'repository-name': 'my-clinic',
  env: 'SETUP_CODE',
  envDescription:
    'Make up a setup code of at least 8 characters. Your new site asks for it once, so nobody else can claim it.',
  envLink: `${DEMO_URL}/#${DEPLOY_ID}`,
  stores: JSON.stringify([
    {
      type: 'integration',
      integrationSlug: 'neon',
      productSlug: 'neon',
      protocol: 'storage',
    },
  ]),
  'demo-title': 'YACMS',
  'demo-description': DESCRIPTION,
  'demo-url': DEMO_URL,
  'demo-image': `${FILES}/main/docs/images/opd-visit.png`,
});

function withParams(address: string, params: Record<string, string>): string {
  const url = new URL(address);
  url.search = new URLSearchParams(params).toString();
  return url.href;
}
