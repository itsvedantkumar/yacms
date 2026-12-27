import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { DEPLOY_URL } from '@/app/(site)/welcome/site';

// Not part of `npm run check`: a clinic may delete or rewrite its Markdown, and that must
// not stop its next release.

/** Something found in a text, and where, so that problems come in the order of the text. */
type Found = { at: number; target: string };

const FENCE =
  /^[-*+\d.) \t>]*(`{3,}|~{3,})[^`\n]*\n[\s\S]*?(?:^[ \t>]*\1[`~]*[ \t]*$|(?![\s\S]))/gm;
/** Where a list item, heading, table row or paragraph starts: inline code ends before it. */
const BLOCK_START = /(\n(?=[ \t\r]*(?:\n|[-*+] |#|\||\d+[.)] )))/;
const INLINE_CODE = /(?<![\\`])(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g;
const COMMENT = /<!--[\s\S]*?-->/g;

const INLINE_LINK = /(?<!\\)\]\(\s*(?=(<[^<>\n]*>|\S+))/g;
const DEFINITION =
  /^[ \t>]*\[(?!\^)[^\]\n]+\]:[ \t]*(<[^<>\n]*>|\S+)(?=[ \t]*$|[ \t]+["'(])/gm;
/** Up to the next tag and not to `>`, which may stand in an `alt`. */
const TAG = /<(a|img|source)\s[^<]*/gi;
const ATTRIBUTE = /\s(href|src|srcset|id|name)\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/gi;
/** `#` headings only: Prettier turns the underlined kind into these. */
const HEADING = /^ {0,3}#{1,6}[ \t].*$|<h([1-6])\b[^>]*>[\s\S]*?<\/h\1>/gim;

const NPM_RUN = /\bnpm run +(?!-)([\w:.-]*\w)/g;
const ADDRESS = /\bhttps?:\/\/[a-z\d][^\s"'`>[\]]*/gi;
const HAS_SCHEME = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

export function findProblems(
  files: Map<string, string>,
  paths: Set<string>,
  npmScripts: string[]
): string[] {
  const anchors = new Map([...files].map(([file, text]) => [file, anchorsOf(text)]));

  function linkProblem(file: string, target: string): string | undefined {
    if (HAS_SCHEME.test(target)) return;
    const [link = '', fragment] = target.split('#', 2);
    const wanted = decode(link.replace(/\?.*$/, ''));
    const from = wanted.startsWith('/') ? '.' : path.posix.dirname(file);
    const found = wanted ? path.posix.join(from, wanted) : file;
    if (!paths.has(found) && !isFolder(found)) return `no such file ${target}`;
    // Only the files that are checked have known headings.
    if (fragment && anchors.get(found)?.has(decode(fragment)) === false) {
      return `no such heading ${target}`;
    }
  }

  function isFolder(name: string): boolean {
    if (name === '.' || name === './') return true;
    const prefix = name.endsWith('/') ? name : `${name}/`;
    return [...paths].some((other) => other.startsWith(prefix));
  }

  const problems = [...files].flatMap(([file, text]) => {
    const links = linksOf(text).map(({ at, target }) => ({
      at,
      problem: linkProblem(file, target),
    }));
    const scripts = [...text.matchAll(NPM_RUN)].map(({ index, 1: name = '' }) => ({
      at: index,
      problem: npmScripts.includes(name) ? undefined : `no such npm script ${name}`,
    }));
    return [...links, ...scripts]
      .sort((a, b) => a.at - b.at)
      .flatMap(({ problem }) => (problem ? `${file}: ${problem}` : []));
  });
  return [...new Set(problems)];
}

export function deployLinkProblems(readme: string, deployUrl: string): string[] {
  const text = withoutCode(readme);
  const links = addressesOf(text).filter(({ target }) =>
    target.startsWith('https://vercel.com/new/clone')
  );
  if (links.length === 0) return ['README.md: no deploy link'];
  return links
    .filter(({ target }) => target !== deployUrl)
    .map(({ at }) => {
      const line = text.slice(0, at).split('\n').length;
      return `README.md: the deploy link in line ${line} is not DEPLOY_URL of src/app/(site)/welcome/site.ts`;
    });
}

/** Blanks code and comments. Everything else stays where it was. */
function withoutCode(text: string): string {
  const blank = (code: string) => code.replace(/[^\n]/g, ' ');
  return text
    .replace(FENCE, blank)
    .split(BLOCK_START)
    .map((block) => block.replace(INLINE_CODE, blank))
    .join('')
    .replace(COMMENT, blank);
}

/** The targets of all Markdown and HTML links and pictures. */
function linksOf(markdown: string): Found[] {
  const text = withoutCode(markdown);
  const inline = [...text.matchAll(INLINE_LINK)].map(({ index, 1: rest = '' }) => ({
    at: index,
    target: plain(rest.startsWith('<') ? rest : upToClosing(rest)),
  }));
  const definitions = [...text.matchAll(DEFINITION)].map(({ index, 1: target = '' }) => ({
    at: index,
    target: plain(target),
  }));
  const html = attributesOf(text).flatMap(({ at, name, value }) => {
    if (name === 'href' || name === 'src') return { at, target: plain(value) };
    if (name !== 'srcset') return [];
    // "a.png 1x, b.png 2x": a comma inside an address has no space or size beside it.
    return value
      .split(/,\s+|(?<=\s[\d.]+[wx]),/)
      .map((picture) => ({ at, target: plain(picture.trim().replace(/\s.*$/, '')) }));
  });
  return [...inline, ...definitions, ...html];
}

function attributesOf(text: string) {
  return [...text.matchAll(TAG)].flatMap((tag) =>
    [...tag[0].matchAll(ATTRIBUTE)].map(({ index, 1: name = '', 2: value = '' }) => ({
      at: tag.index + index,
      tag: tag[1]!.toLowerCase(),
      name: name.toLowerCase(),
      value: value.replace(/^["']|["']$/g, ''),
    }))
  );
}

/** Every web address, also one that is not a link. */
function addressesOf(text: string): Found[] {
  return [...text.matchAll(ADDRESS)].map(({ index, 0: address }) => ({
    at: index,
    // Without the end of the sentence or tag that it stands in.
    target: plain(
      upToClosing(address)
        .replace(/<\/.*$/, '')
        .replace(/[.,;:!?*_~]+$/, '')
    ),
  }));
}

/** Cuts at the `)` that closes the link, not at one of the address, as in `src/(app)/a.ts`. */
function upToClosing(text: string): string {
  let open = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '(') open++;
    else if (text[i] === ')' && open-- === 0) return text.slice(0, i);
  }
  return text;
}

/** An address as the browser gets it: no angle brackets, backslashes or `&amp;`. */
function plain(target: string): string {
  return target
    .replace(/^<|>$/g, '')
    .replace(/\\([^\w\s])/g, '$1')
    .replaceAll('&amp;', '&');
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return text; // A "%" that encodes nothing stands for itself, as in a browser.
  }
}

/** What a `#fragment` may name: GitHub's names of the headings, and `<a id>`. */
function anchorsOf(markdown: string): Set<string> {
  const text = withoutCode(markdown);
  const anchors = new Set<string>();
  const repeats = new Map<string, number>();
  for (const { index, 0: heading } of text.matchAll(HEADING)) {
    // From the text itself: code in a heading counts.
    const name = slug(markdown.slice(index, index + heading.length));
    let anchor = name;
    while (anchors.has(anchor)) {
      const repeat = (repeats.get(name) ?? 0) + 1;
      repeats.set(name, repeat);
      anchor = `${name}-${repeat}`;
    }
    anchors.add(anchor);
  }
  for (const { tag, name, value } of attributesOf(text)) {
    if (tag === 'a' && (name === 'id' || name === 'name')) anchors.add(value);
  }
  return anchors;
}

function slug(heading: string): string {
  const visible = heading
    .replace(/^ *#+|[ \t]#+[ \t]*$|^<h[^>]*>|<\/h\d>$/gi, '')
    .trim()
    .split(/(`+[^`]*`+)/)
    .map((part) =>
      part.startsWith('`')
        ? part
        : part
            .replace(/!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)|\]\[[^\]]*\]|<[^>]*>|&#?\w+;/g, '')
            // Marks of emphasis, not the "_" inside a name.
            .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, '')
    )
    .join('');
  return visible
    .toLowerCase()
    .replace(/[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc} -]/gu, '')
    .replaceAll(' ', '-');
}

if (import.meta.main) await main();

async function main() {
  const { values } = parseArgs({
    options: { online: { type: 'boolean', default: false } },
  });
  process.chdir(path.join(import.meta.dirname, '..'));

  const paths = listFiles();
  const files = new Map(
    paths
      .filter((file) => file.endsWith('.md') && !file.startsWith('docs/research/'))
      .map((file) => [file, readFileSync(file, 'utf8')])
  );
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    scripts: Record<string, string>;
  };

  const problems = findProblems(files, new Set(paths), Object.keys(scripts));
  const readme = files.get('README.md');
  if (readme !== undefined) problems.push(...deployLinkProblems(readme, DEPLOY_URL));
  if (values.online) {
    const { dead, unknown } = await checkAddresses(files);
    problems.push(...dead);
    unknown.forEach((line) => console.log(line));
  }

  if (problems.length > 0) {
    problems.forEach((problem) => console.error(problem));
    process.exitCode = 1;
  } else {
    console.log(`check-docs: ${files.size} files, no problems`);
  }
}

/** The files of the repo, with new ones and without those deleted from the disk. */
function listFiles(): string[] {
  try {
    // -z: otherwise git puts names with other than English letters in quotes.
    const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
    const list = execFileSync('git', args, { encoding: 'utf8', stdio: 'pipe' });
    return [...new Set(list.split('\0'))].filter((file) => file && existsSync(file));
  } catch (error) {
    console.error(`check-docs: git cannot list the files. ${(error as Error).message}`);
    process.exit(1);
  }
}

async function checkAddresses(files: Map<string, string>) {
  const found = [...files].flatMap(([file, text]) =>
    addressesOf(text)
      .map(({ target }) => ({ file, address: target.replace(/#.*$/, '') }))
      .filter(
        ({ address }) => !/<|…|your-|\/\/(?:localhost|127\.0\.0\.1)\b/.test(address)
      )
  );

  const answers = new Map<string, number | 'no answer'>();
  const waiting = new Set(found.map(({ address }) => address)).values();
  const work = async () => {
    for (const address of waiting) answers.set(address, await ask(address));
  };
  await Promise.all(Array.from({ length: 5 }, work));

  const dead = new Set<string>();
  const unknown = new Set<string>();
  for (const { file, address } of found) {
    const answer = answers.get(address)!;
    if (answer === 403 || answer === 429) {
      // Some sites refuse every script, so this says nothing about the page.
      unknown.add(`${file}: could not be checked (${answer}) ${address}`);
    } else if (answer === 'no answer' || answer >= 400) {
      dead.add(`${file}: ${answer} ${address}`);
    }
  }
  return { dead, unknown };
}

async function ask(address: string): Promise<number | 'no answer'> {
  let answer: number | 'no answer' = 'no answer';
  // Some servers do not know HEAD, so only GET decides that a page is gone.
  for (const method of ['HEAD', 'GET']) {
    try {
      const response = await fetch(address, {
        method,
        headers: {
          'user-agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(20_000),
      });
      await response.body?.cancel();
      answer = response.status;
    } catch {
      answer = 'no answer'; // No such server, no connection, or too slow: all reported.
    }
    if (answer !== 'no answer' && answer < 400) break;
  }
  return answer;
}
