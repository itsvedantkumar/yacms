import { expect, test } from 'vitest';
import { deployLinkProblems, findProblems } from '../../scripts/check-docs';

/** Checks made-up files. `others` are files of the repo that are not Markdown. */
function check(files: Record<string, string>, ...others: string[]) {
  const paths = new Set([...Object.keys(files), ...others]);
  return findProblems(new Map(Object.entries(files)), paths, ['check', 'test:e2e']);
}

const FENCE = '```';

test('links that lead somewhere are fine', () => {
  const readme = [
    '# Clinic',
    '[guide](docs/guide.md), [folder](docs), [folder](docs/), [root](.), [code](src/(site)/a.ts)',
    '[titled](docs/guide.md "The guide") and [angle](<docs/my file.md>)',
    '[![picture in a link](docs/a%5B1%5D.png)](docs/my%20file.md)',
    '[by reference][guide], [web](https://example.com/none.md), [mail](mailto:a@example.com)',
    '<a href="docs/guide.md#set-up"><img alt="a > b" src="docs/a%5B1%5D.png?raw=true"></a>',
    '<source srcset="docs/a[1].png 1x, docs/b.png 2x">',
    '',
    '[guide]: docs/guide.md#set-up "The guide"',
    '[^1]: footnote',
  ].join('\n');
  const guide = '## Set up\n[up](../README.md#clinic) [root](/README.md) [here](#set-up)';
  const files = { 'README.md': readme, 'docs/guide.md': guide, 'docs/my file.md': '' };
  expect(check(files, 'docs/a[1].png', 'docs/b.png', 'src/(site)/a.ts')).toEqual([]);
});

test.each([
  ['a link', '[b](../b.md)', '../b.md'],
  ['the second link of a line', '[a](a.md)[b](b.md)', 'b.md'],
  ['a link out of the repo', '[b](../../a.md)', '../../a.md'],
  ['a link from the root', '[b](/a.md)', '/a.md'],
  ['a link with other capitals', '[b](A.md)', 'A.md'],
  ['a picture in a link', '[![b](b.png)](a.md)', 'b.png'],
  ['a link around a picture', '[![b](a.png)](b.md)', 'b.md'],
  ['a definition', '[b]: b.md', 'b.md'],
  ['angle brackets', '[b](<b c.md>)', 'b c.md'],
  ['an <a>', '<a class="x" href="b.md">b</a>', 'b.md'],
  ['an <img>', '<img\n  alt="b"\n  src="b.png"\n>', 'b.png'],
  ['a <source>', '<source srcset="a.png 1x,b.png 2x">', 'b.png'],
  ['a "%" that encodes nothing', '[b](100%.md)', '100%.md'],
])('a missing file is found: %s', (_name, text, target) => {
  expect(check({ 'docs/a.md': text }, 'docs/a.png')).toEqual([
    `docs/a.md: no such file ${target}`,
  ]);
});

test('headings get the names that GitHub gives them', () => {
  const headings = [
    '# What is it? (In short) #',
    '## The `user_id` of [a *patient*](x.md) & _more_',
    '## `npm start <name>`',
    '## Notes',
    '## Notes',
    '## Notes 1',
    '## Notes',
    '<h2 align="center">Good <b>morning</b></h2>',
    '<a id="by-id"></a><a name="by-name"></a>',
    FENCE,
    '# only a comment',
    FENCE,
  ].join('\n');
  const good = [
    'what-is-it-in-short',
    'the-user_id-of-a-patient--more',
    'npm-start-name',
    'notes',
    'notes-1',
    'notes-1-1',
    'notes-2',
    'good-morning',
    'by-id',
    'by-name',
  ];
  const links = [...good, 'notes-3', 'only-a-comment'].map((id) => `[x](b.md#${id})`);
  expect(check({ 'a.md': links.join('\n'), 'b.md': headings, 'x.md': '' })).toEqual([
    'a.md: no such heading b.md#notes-3',
    'a.md: no such heading b.md#only-a-comment',
  ]);
});

test('a missing heading of the same file is found, and one of a source file is not asked for', () => {
  const readme = '[there](#put-it-online) [line](src/a.ts#L10) [top](#)';
  expect(check({ 'README.md': readme }, 'src/a.ts')).toEqual([
    'README.md: no such heading #put-it-online',
  ]);
});

test('unknown npm scripts are found in text, inline code and code fences', () => {
  const readme = [
    'First npm run check. Then `npm run tset:e2e`, or `npm run <name>`.',
    `${FENCE}sh`,
    'npm run chekc && npm run test:e2e -- --headed',
    FENCE,
  ].join('\n');
  expect(check({ 'README.md': readme })).toEqual([
    'README.md: no such npm script tset:e2e',
    'README.md: no such npm script chekc',
  ]);
});

test('links in code and comments are ignored, those after them are not', () => {
  const readme = [
    `${FENCE}md`,
    '[x](fence.md) ` <img src="fence.png">',
    FENCE,
    '~~~',
    FENCE,
    '[x](tilde.md)',
    '~~~',
    `1. ${FENCE}md`,
    '   [x](list.md)',
    `   ${FENCE}`,
    'Write `[x](inline.md)` or ``a ` [x](double.md)``. [x](one.md)',
    '',
    'A lone ` here. [x](two.md)',
    '',
    'A lone ` there. <!-- [x](comment.md) --> [x](three.md)',
  ].join('\n');
  expect(check({ 'README.md': readme })).toEqual([
    'README.md: no such file one.md',
    'README.md: no such file two.md',
    'README.md: no such file three.md',
  ]);
});

test('problems come in the order of the text, each one once', () => {
  const text = '<img src="c.png"> npm run b [a](a.md) npm run b <img src="c.png">';
  expect(check({ 'z.md': text, 'b.md': '[z](y.md)' })).toEqual([
    'z.md: no such file c.png',
    'z.md: no such npm script b',
    'z.md: no such file a.md',
    'b.md: no such file y.md',
  ]);
});

const DEPLOY =
  'https://vercel.com/new/clone?repository-url=https%3A%2F%2Fx.example&env=CODE';

test('the right deploy link is fine in every way of writing it', () => {
  const readme = [
    `**[Put it online](${DEPLOY})**`,
    `[![Deploy](https://vercel.com/button)](${DEPLOY} "Deploy")`,
    `<a href="${DEPLOY.replace('&', '&amp;')}">Put it online</a>`,
    `<${DEPLOY}>`,
    `[deploy]: ${DEPLOY}`,
  ].join('\n');
  expect(deployLinkProblems(readme, DEPLOY)).toEqual([]);
});

test('every wrong deploy link is named by its line', () => {
  const readme = `[a](${DEPLOY})\n[b](${DEPLOY}2)\n\n<a href="https://vercel.com/new/clone">c</a>`;
  expect(deployLinkProblems(readme, DEPLOY)).toEqual([
    expect.stringMatching(/^README\.md: .*line 2\b/),
    expect.stringMatching(/^README\.md: .*line 4\b/),
  ]);
  expect(deployLinkProblems(readme, DEPLOY).join()).not.toContain('https://');
});

test('a README without a deploy link is a problem, also with one in code', () => {
  for (const readme of ['# Clinic', `${FENCE}\n${DEPLOY}\n${FENCE}`]) {
    expect(deployLinkProblems(readme, DEPLOY)).toEqual(['README.md: no deploy link']);
  }
});
