/*
 * Takes the pictures of the README from the demo clinic, into `docs/images`, or with
 * `--page` those of the front page, into the folder of that page.
 *
 *   npm run build && npx tsx scripts/readme-pictures.ts
 *     starts a demo of its own, takes the pictures and stops it.
 *   npx tsx scripts/readme-pictures.ts <address>
 *     takes them from a public demo that is already running.
 *   npx tsx scripts/readme-pictures.ts --page [address]
 *     the same for the front page.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import {
  type Browser,
  type BrowserContextOptions,
  chromium,
  type Locator,
  type Page,
} from '@playwright/test';
import sharp from 'sharp';
import { clinicConfig } from '../clinic.config';
import { DEMO_PASSWORDS } from '../tests/e2e/seed-data';
import { PHOTOGRAPHED_DELIVERY } from './demo/catalog';

const FOLDER = 'docs/images';
const PAGE_FOLDER = 'src/app/(site)/welcome';
const FONT =
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2';

const HOST = '127.0.0.1';
const PORT = 3220;
const OWN_DEMO = `http://localhost:${PORT}`;
const DATABASE = '.data/pictures';
const DEMO_ENV = {
  // Set even when empty, so that `.env.local` cannot fill them in.
  DATABASE_URL: '',
  DATABASE_URL_UNPOOLED: '',
  PGLITE_DIR: DATABASE,
  DEMO_BANNER: '1',
  DEMO_PUBLIC: '1',
  APP_URL: OWN_DEMO,
  ...DEMO_PASSWORDS,
};

const LAPTOP = { viewport: { width: 1280, height: 812 }, deviceScaleFactor: 2 };
/** For screens with few rows, which would else be mostly empty. */
const SHORT = { width: 1280, height: 560 };
const PHONE = {
  viewport: { width: 393, height: 800 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

/** On the front page the picture is less tall, so that more of it is seen at first. */
const WIDE = { width: 1280, height: 720 };
/** How much of the screen of a phone a card of the front page shows. */
const CARD = { x: 0, width: PHONE.viewport.width, height: 304 };
/** What is seen above that part, or below it. */
const CARD_EDGE = 12;

type Desk = 'Owner' | 'Front desk' | 'Doctor' | 'Pharmacy' | 'Lab';
type Mark = { png: Buffer; ink: string };

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    options: { page: { type: 'boolean' } },
    allowPositionals: true,
  });
  const [address] = positionals;
  const takePictures = values.page ? takePagePictures : takeReadmePictures;
  if (address) {
    const demo = addressOf(address);
    await step(`No answer from ${demo}`, () => checkHealth(demo));
    return takePictures(demo);
  }
  await step(`Port ${PORT} is not free`, checkPortIsFree);
  await rm(DATABASE, { recursive: true, force: true });
  await run(['tsx', 'scripts/migrate.ts']);
  await run(['tsx', 'scripts/seed-demo.ts']);
  const stop = await startServer();
  try {
    await takePictures(OWN_DEMO);
  } finally {
    stop();
  }
}

function addressOf(text: string): string {
  const url = URL.canParse(text) ? new URL(text) : null;
  if (!url || !/^https?:$/.test(url.protocol)) {
    throw new Error(`"${text}" is not an address. Example: https://demo.example.com`);
  }
  return url.origin;
}

/** Says in which step something failed. */
async function step<T>(problem: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw new Error(`${problem}: ${reasonOf(error)}`, { cause: error });
  }
}

function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // `fetch` says only "fetch failed"; the reason is one level down.
  const isFetch = error.message === 'fetch failed' && error.cause instanceof Error;
  return isFetch ? (error.cause as Error).message : error.message;
}

async function checkHealth(demo: string): Promise<void> {
  // A deployed demo that nobody has opened for a while takes some seconds to start.
  const response = await fetch(`${demo}/api/health`, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`/api/health answers ${response.status}`);
}

/** Else the pictures could come from whatever answers there. */
async function checkPortIsFree(): Promise<void> {
  const probe = createServer().listen(PORT, HOST);
  await once(probe, 'listening');
  probe.close();
  await once(probe, 'close');
}

async function run(command: string[]): Promise<void> {
  const child = spawn('npx', ['--no-install', ...command], {
    env: { ...process.env, ...DEMO_ENV },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const problem = `"${command.join(' ')}" failed`;
  const [code, signal] = await step(problem, () => once(child, 'exit'));
  if (code !== 0) throw new Error(`${problem}: ended with ${signal ?? `code ${code}`}`);
}

/** Resolves once the demo answers, with what stops it. */
async function startServer(): Promise<() => void> {
  // Only this computer may reach it: it signs in without a password.
  const command = ['next', 'start', '-H', HOST, '-p', String(PORT)];
  const server = spawn('npx', ['--no-install', ...command], {
    env: { ...process.env, ...DEMO_ENV },
    stdio: ['ignore', 'inherit', 'inherit'],
    // `npx` starts the real server as its child. In a group of their own both can be stopped.
    detached: true,
  });
  const problem = `"${command.join(' ')}" failed`;
  await step(problem, () => once(server, 'spawn'));

  // Also when the script itself is stopped halfway.
  const stop = () => {
    process.off('exit', stop);
    stopGroup(server);
  };
  process.on('exit', stop);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.once(signal, () => process.exit(1));
  }
  try {
    await step(problem, () => untilHealthy(server));
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}

function stopGroup({ pid }: ChildProcess): void {
  try {
    // At once: its database is made again on every run.
    process.kill(-pid!, 'SIGKILL');
  } catch (error) {
    // It has already ended.
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

async function untilHealthy(server: ChildProcess): Promise<void> {
  const deadline = Date.now() + 240_000;
  for (;;) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error('it ended before it answered. Is there a build?');
    }
    try {
      return await checkHealth(OWN_DEMO);
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await sleep(250);
    }
  }
}

type Take = (name: string, shoot: () => Promise<Buffer>) => Promise<Buffer>;

/** Writes them only when all of them are there, so that a failure changes nothing. */
async function savePictures(
  demo: string,
  folder: string,
  takeAll: (browser: Browser, take: Take, pictures: Map<string, Buffer>) => Promise<void>
): Promise<void> {
  const browser = await step('The browser did not start', () => chromium.launch());
  const pictures = new Map<string, Buffer>();
  try {
    await takeAll(
      browser,
      async (name, shoot) => {
        const picture = await step(`${name} from ${demo} failed`, shoot);
        pictures.set(name, picture);
        return picture;
      },
      pictures
    );
  } finally {
    await browser.close();
  }

  await mkdir(folder, { recursive: true });
  for (const [name, picture] of pictures) {
    await writeFile(`${folder}/${name}`, picture);
    console.log(`${folder}/${name}: ${Math.round(picture.length / 1024)} KB`);
  }
}

function takeReadmePictures(demo: string): Promise<void> {
  return savePictures(demo, FOLDER, async (browser, take, pictures) => {
    const takeDesk = (name: string, shoot: () => Promise<Buffer>) =>
      take(name, async () => shootFramed(browser, await shoot()));

    const frontDesk = await signIn(browser, demo, 'Front desk');
    const opdDay = await take('opd-day.png', () => shootOpdDay(frontDesk));
    await takeDesk('opd-visit.png', () => shootOpdVisit(frontDesk));
    const doctor = await signIn(browser, demo, 'Doctor');
    await takeDesk('doctor.png', () => shootSummary(doctor));
    const pharmacy = await signIn(browser, demo, 'Pharmacy');
    await pharmacy.setViewportSize(SHORT);
    await takeDesk('pharmacy.png', () => shootScreen(pharmacy, '/pharmacy', 'Pharmacy'));
    const lab = await signIn(browser, demo, 'Lab');
    await lab.setViewportSize(SHORT);
    await takeDesk('lab.png', () => shootScreen(lab, '/lab', 'Lab'));
    const owner = await signIn(browser, demo, 'Owner');
    await takeDesk('owner.png', () => shootScreen(owner, '/', HOME));

    // One sign-in for both: the demo counts how often one address opens it.
    const storageState = await owner.context().storageState();
    const phone = await openPage(browser, { ...PHONE, baseURL: demo, storageState });
    const ownerPhone = await take('owner-phone.png', () => shootScreen(phone, '/', HOME));

    const mark = await step(`mark.png from ${demo} failed`, () =>
      shootMark(browser, demo)
    );
    pictures.set('mark.png', mark.png);
    await take('banner.png', () => shootBanner(browser, opdDay, ownerPhone));
    await take('social-preview.png', () => shootSocial(browser, opdDay, mark));
  });
}

function takePagePictures(demo: string): Promise<void> {
  return savePictures(demo, PAGE_FOLDER, async (browser, take) => {
    const takeWebp = (name: string, shoot: () => Promise<Buffer>) =>
      take(`${name}.webp`, async () =>
        sharp(await shoot())
          .webp({ quality: 90 })
          .toBuffer()
      );
    /** A computer and a phone, and one for the cards, all with one sign-in. */
    const openDesk = async (desk: Desk) => {
      const laptop = await signIn(browser, demo, desk);
      await laptop.setViewportSize(WIDE);
      const storageState = await laptop.context().storageState();
      const options = { ...PHONE, baseURL: demo, storageState };
      const phone = await openPage(browser, options);
      const close = await openPage(browser, { ...options, deviceScaleFactor: 3 });
      return { laptop, phone, close };
    };

    const owner = await openDesk('Owner');
    await takeWebp('owner-laptop', () => shootScreen(owner.laptop, '/', HOME));
    await takeWebp('owner-phone', () => shootScreen(owner.phone, '/', HOME));
    await takeWebp('card-day-end', async () => {
      await openScreen(owner.close, '/reports/day-end', 'Day-end collection');
      const upi = owner.close.getByRole('listitem').filter({ hasText: 'UPI' }).first();
      return shootCard(owner.close, upi, 'end');
    });
    await takeWebp('card-log', async () => {
      const cancelled = owner.close.getByRole('link', { name: /^Cancelled bill/ });
      let number = 1;
      do {
        await openScreen(owner.close, `/reports/audit?page=${number++}`, 'Audit log');
      } while ((await cancelled.count()) === 0 && number < 20);
      return shootCard(owner.close, cancelled.first());
    });

    const frontDesk = await openDesk('Front desk');
    await takeWebp('front-desk-laptop', () => shootOpdDay(frontDesk.laptop));
    await takeWebp('front-desk-phone', async () => {
      await frontDesk.phone.goto(frontDesk.laptop.url());
      await visitPane(frontDesk.phone).waitFor();
      return shoot(frontDesk.phone);
    });
    await takeWebp('card-whatsapp', async () => {
      const { laptop, close } = frontDesk;
      const words = 'Send bill on WhatsApp';
      if (!(await openVisit(laptop, /Paid/, words))) throw new Error('no paid visit');
      await close.goto(laptop.url());
      return shootCard(close, close.getByRole('button', { name: words }), 'end');
    });

    const doctor = await openDesk('Doctor');
    await takeWebp('doctor-laptop', () => shootSummary(doctor.laptop));
    await takeWebp('doctor-phone', () => shootScreen(doctor.phone, '/', HOME));

    const pharmacy = await openDesk('Pharmacy');
    await takeWebp('pharmacy-laptop', () => shootScreen(pharmacy.laptop, '/', HOME));
    await takeWebp('pharmacy-phone', () => shootScreen(pharmacy.phone, '/', HOME));
    await takeWebp('card-stock', async () => {
      const { close } = pharmacy;
      const [medicine] = Object.keys(PHOTOGRAPHED_DELIVERY.batches);
      await openScreen(close, '/pharmacy/medicines', 'Medicines');
      await close.getByRole('link', { name: medicine }).first().click();
      await close.getByRole('link', { name: "Supplier's bill" }).first().click();
      const photo = close.getByRole('img', { name: /^Supplier's bill/ }).first();
      await photo.scrollIntoViewIfNeeded();
      await decodeImages(close);
      return shootCard(close, photo);
    });

    const lab = await openDesk('Lab');
    await takeWebp('lab-laptop', () => shootScreen(lab.laptop, '/', HOME));
    await takeWebp('lab-phone', () => shootScreen(lab.phone, '/', HOME));
  });
}

async function openPage(browser: Browser, options: BrowserContextOptions): Promise<Page> {
  const context = await browser.newContext({
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    reducedMotion: 'reduce',
    ...options,
  });
  return context.newPage();
}

async function signIn(browser: Browser, demo: string, desk: Desk): Promise<Page> {
  return step(`Signing in to ${demo} as ${desk} failed`, async () => {
    const page = await openPage(browser, { ...LAPTOP, baseURL: demo });
    await page.goto('/login');
    await page.getByRole('heading', { name: 'Try the demo as' }).waitFor();
    await page.getByRole('button', { name: desk, exact: true }).click();
    await page.getByRole('button', { name: 'Sign out' }).waitFor();
    return page;
  });
}

/** Home greets whoever is signed in. */
const HOME = /^Good (morning|afternoon|evening), /;

type Title = string | RegExp;

async function openScreen(page: Page, path: string, title: Title): Promise<void> {
  await page.goto(path);
  await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
}

async function shootScreen(page: Page, path: string, title: Title): Promise<Buffer> {
  await openScreen(page, path, title);
  return shoot(page);
}

const visitPane = (page: Page) => page.getByRole('region', { name: /^Visit of / });

const visitRows = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('row')
    .filter({ has: page.locator('a') });

/** Opens the first visit of today that says this and offers that. `false` without one. */
async function openVisit(
  page: Page,
  says: string | RegExp,
  offers: string | RegExp
): Promise<boolean> {
  await openScreen(page, '/opd', 'OPD');
  const found = visitRows(page).filter({ hasText: says });

  // Each doctor has a list of their own, and which one still has a fee to come differs
  // from one weekday to the next.
  const doctors = page.getByRole('navigation', { name: 'Doctors' }).getByRole('link');
  const lists = await doctors.evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')!)
  );
  for (const list of lists) {
    await openScreen(page, list, 'OPD');
    if ((await found.count()) === 0) continue;
    await found.first().getByRole('link').first().click();
    await visitPane(page).getByRole('button', { name: offers }).waitFor();
    return true;
  }
  return false;
}

async function shootOpdDay(page: Page): Promise<Buffer> {
  if (!(await openVisit(page, 'Collect', /^Collect ₹/))) {
    await openScreen(page, '/opd', 'OPD');
    await visitRows(page).first().getByRole('link').first().click();
    await visitPane(page).waitFor();
  }
  return shoot(page);
}

async function shootOpdVisit(page: Page): Promise<Buffer> {
  await openScreen(page, '/opd/new', 'New visit');
  const form = page.getByRole('main');
  await form.getByRole('combobox', { name: 'Patient' }).fill('Example');
  await form.getByRole('listbox').getByRole('option').first().click();
  await form.getByRole('group', { name: 'Patient' }).waitFor();
  const doctors = form.getByRole('radiogroup', { name: 'Doctor' });
  if ((await doctors.getByRole('radio', { checked: true }).count()) === 0) {
    const isOut = /not today|away/;
    await doctors.locator('label').filter({ hasNotText: isOut }).first().click();
  }
  await form.getByText(/^Token \d+$/).waitFor();
  // Until it knows the earlier visits, which decide the fee, the button says "One moment…".
  const book = form.getByRole('button', { name: /^Book (visit|and collect fee)$/ });
  await book.waitFor();
  // A free follow-up would leave out the payment, which is half of the screen.
  if ((await book.textContent())?.trim() === 'Book visit') {
    const types = form.getByRole('radiogroup', { name: 'Visit type' });
    await types.locator('label').filter({ hasText: 'New visit' }).click();
    await form.getByRole('button', { name: 'Book and collect fee' }).waitFor();
  }
  return shoot(page);
}

async function shootSummary(page: Page): Promise<Buffer> {
  await openScreen(page, '/', HOME);
  const main = page.getByRole('main');
  await main.locator('a[href$="/summary"]').first().click();
  await main.getByRole('button', { name: /^Sign/ }).first().waitFor();
  return shoot(page);
}

type Clip = { x: number; y: number; width: number; height: number };

/** What the window shows, with nothing chosen by the keyboard or under the mouse. */
async function shoot(page: Page, clip?: Clip): Promise<Buffer> {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo(0, 0);
    await document.fonts.ready;
  });
  return page.screenshot({ animations: 'disabled', clip, fullPage: Boolean(clip) });
}

/** A part of a phone screen that starts just above `part`, or ends just below it. */
async function shootCard(
  page: Page,
  part: Locator,
  edge: 'start' | 'end' = 'start'
): Promise<Buffer> {
  const { top, bottom } = await part.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { top: box.top + window.scrollY, bottom: box.bottom + window.scrollY };
  });
  const y = Math.round(
    edge === 'start' ? top - CARD_EDGE : bottom + CARD_EDGE - CARD.height
  );
  return shoot(page, { ...CARD, y });
}

/** The sign beside the clinic's name, and the colour of the app's text. */
async function shootMark(browser: Browser, demo: string): Promise<Mark> {
  const page = await openPage(browser, {
    ...LAPTOP,
    deviceScaleFactor: 4,
    baseURL: demo,
  });
  await page.goto('/login');
  // Not by role: what is hidden below has none.
  const mark = page.locator('main p > span:has(> svg)').first();
  const ink = await mark.evaluate((element: HTMLElement) => {
    // Alone, on no background, and on whole pixels, so that its edges stay sharp.
    for (let behind = element.parentElement; behind; behind = behind.parentElement) {
      behind.style.background = 'transparent';
    }
    document.body.style.visibility = 'hidden';
    element.style.visibility = 'visible';
    element.style.position = 'fixed';
    element.style.inset = '0 auto auto 0';
    return getComputedStyle(document.body).color;
  });
  return { png: await mark.screenshot({ omitBackground: true }), ink };
}

/** With an edge that shows on a light and on a dark README. */
async function shootFramed(browser: Browser, screen: Buffer): Promise<Buffer> {
  const page = await openPage(browser, LAPTOP);
  await page.setContent(`
    <style>
      body { margin: 0; }
      img {
        display: block;
        box-sizing: border-box;
        width: 1280px;
        border: 2px solid rgb(127 127 127 / 45%);
        border-radius: 14px;
      }
    </style>
    <img src="${dataUrl('image/png', screen)}">
  `);
  await decodeImages(page);
  const picture = await page.locator('img').screenshot({ omitBackground: true });
  await page.context().close();
  return picture;
}

/** The laptop and the phone together, on nothing, for a light and a dark README. */
async function shootBanner(browser: Browser, laptop: Buffer, phone: Buffer) {
  const page = await openPage(browser, {
    viewport: { width: 1200, height: 760 },
    deviceScaleFactor: 2,
  });
  await page.setContent(`
    <style>
      body { margin: 0; }
      /* The last faint trace of a shadow would else end in a line on the page around it. */
      div {
        position: relative;
        height: 760px;
        --fade: transparent, black 16px calc(100% - 16px), transparent;
        mask: linear-gradient(var(--fade)), linear-gradient(to right, var(--fade));
        mask-composite: intersect;
      }
      img {
        position: absolute;
        box-sizing: border-box;
        border: 1px solid rgb(127 127 127 / 35%);
        box-shadow: 0 24px 60px rgb(15 23 42 / 18%);
      }
      .laptop { left: 52px; top: 16px; width: 1040px; border-radius: 12px; }
      /* Below the fee of the visit, and without the last 14 px, which show half a row. */
      .phone {
        right: 40px;
        bottom: 48px;
        width: 232px;
        height: 458px;
        border-radius: 20px;
        object-fit: cover;
        object-position: top;
      }
    </style>
    <div>
      <img class="laptop" src="${dataUrl('image/png', laptop)}">
      <img class="phone" src="${dataUrl('image/png', phone)}">
    </div>
  `);
  return shootDrawing(page);
}

/** What GitHub and chat apps show beside a link to the project. */
async function shootSocial(browser: Browser, laptop: Buffer, mark: Mark) {
  const font = await readFile(FONT);
  const page = await openPage(browser, {
    viewport: { width: 1280, height: 640 },
    deviceScaleFactor: 1,
  });
  await page.setContent(`
    <style>
      @font-face {
        font-family: Inter;
        font-weight: 100 900;
        src: url(${dataUrl('font/woff2', font)}) format('woff2');
      }
      body {
        position: relative;
        height: 640px;
        margin: 0;
        overflow: hidden;
        background: white;
        color: ${mark.ink};
        font-family: Inter;
      }
      .words {
        position: absolute;
        inset: 0 auto 0 72px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        width: 440px;
      }
      .name {
        display: flex;
        align-items: center;
        gap: 16px;
        margin: 0 0 32px;
        font-size: 36px;
        font-weight: 640;
        letter-spacing: -0.02em;
      }
      .name img { width: 64px; }
      h1 {
        margin: 0;
        font-size: 48px;
        font-weight: 680;
        line-height: 56px;
        letter-spacing: -0.03em;
        text-wrap: balance;
      }
      .screen {
        position: absolute;
        left: 564px;
        top: 104px;
        width: 1040px;
        border: 1px solid rgb(127 127 127 / 35%);
        border-radius: 14px;
        box-shadow: 0 24px 60px color-mix(in srgb, ${clinicConfig.accent} 24%, transparent);
      }
    </style>
    <div class="words">
      <p class="name"><img src="${dataUrl('image/png', mark.png)}">YACMS</p>
      <h1>Clinic software your front desk can use on day one</h1>
    </div>
    <img class="screen" src="${dataUrl('image/png', laptop)}">
  `);
  return shootDrawing(page);
}

const dataUrl = (type: string, file: Buffer) =>
  `data:${type};base64,${file.toString('base64')}`;

async function decodeImages(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((image) => image.decode()));
    await document.fonts.ready;
  });
}

async function shootDrawing(page: Page): Promise<Buffer> {
  await decodeImages(page);
  return page.screenshot({ omitBackground: true });
}

try {
  await main();
} catch (error) {
  console.error(`readme-pictures: ${reasonOf(error)}`);
  process.exitCode = 1;
}
