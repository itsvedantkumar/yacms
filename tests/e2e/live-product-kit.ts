import {
  test as base,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Locator,
  type Page,
  type Request,
  type TestInfo,
} from '@playwright/test';
import type { Role } from '../../src/auth/permissions';
import { expectNoSidewaysScroll, expectWholeAmounts, type Frame, frame } from './checks';
import { HOME_TITLE, homeTitle, openMenu, signIn } from './fixtures';

/*
 * What `live-product.spec.ts` stands on: windows that watch themselves for errors, and
 * jobs that are reported one by one, so that a defect in one does not hide the next.
 */

/** The answers a clinic gives: a page and its parts can take long on a far server. */
export const PATIENCE = 30_000;

/** A line of the menu. "Pending payments" also says how many bills. */
export const entryName = (label: string) =>
  label === 'Pending payments' ? /^Pending payments( \d+ bills?)?$/ : label;

type Fixtures = {
  clinic: Clinic;
  /**
   * For a clinic, or a copy of one, with real patients: no recording and no picture of its
   * screens is kept, and a failure is told without what stood on them.
   */
  isPrivate: boolean;
};

/**
 * `clinic` is one journey. Its windows are recorded only after the sign-in, because a
 * recording holds what was typed; hence no automatic recording at all.
 */
export const test = base.extend<Fixtures>({
  isPrivate: [process.env.LIVE_PRIVATE === '1', { option: true }],
  clinic: [
    async ({ browser, isPrivate }, provide, testInfo) => {
      // Otherwise Playwright writes down the text of the screen when a test fails.
      if (isPrivate) process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
      const clinic = new Clinic(browser, testInfo, isPrivate);
      await provide(clinic);
      await clinic.close();
    },
    { timeout: 5 * 60_000 },
  ],
});

/** Types a password without it ever being part of an error message. */
export async function typeSecret(box: Locator, secret: string): Promise<void> {
  try {
    await box.fill(secret);
  } catch {
    throw new Error('The box for a password could not be typed into.');
  }
}

export class Clinic {
  /** In every name of this journey, so that nobody else has it. Letters only. */
  readonly tag = Array.from({ length: 6 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26))
  ).join('');
  private readonly desks = new Map<Role, Desk>();
  private readonly windows: Desk[] = [];
  private readonly failures: string[] = [];
  private jobCount = 0;
  private hasJustFailed = false;
  private phoneCount = Math.floor(Math.random() * 100);

  constructor(
    private readonly browser: Browser,
    private readonly testInfo: TestInfo,
    private readonly isPrivate: boolean
  ) {}

  /** `Smoke Asha qwerty`: every record made here says what it is. */
  name(what: string): string {
    return `Smoke ${what} ${this.tag}`;
  }

  /**
   * One of the hundred numbers of made-up patients, which are never called. This journey
   * uses it once, but a patient of another one may have it too.
   */
  phone(): string {
    this.phoneCount += 1;
    return `90000000${String(this.phoneCount % 100).padStart(2, '0')}`;
  }

  /** The window of this role, signed in at its first use. */
  async desk(role: Role): Promise<Desk> {
    const known = this.desks.get(role);
    if (known) return known;
    const desk = await this.openWindow(role, await this.sessionOf(role));
    this.desks.set(role, desk);
    return desk;
  }

  /** The same person signs in once more; that window can be signed out alone. */
  async newSession(role: Role): Promise<Desk> {
    return this.openWindow(`${role}-again`, await this.sessionOf(role));
  }

  /**
   * A second window of the same login. `isSecret` leaves it out of every recording;
   * otherwise there are pictures and requests, but not the page after every click: in
   * WebKit that takes two seconds each time on a long list, and this window reads those.
   */
  async secondWindow(desk: Desk, { isSecret = false } = {}): Promise<Desk> {
    const state = await desk.page.context().storageState();
    return this.openWindow(desk.name, state, { isSecret });
  }

  /** Nobody is signed in. Never recorded: this is where passwords are typed. */
  async stranger(): Promise<Desk> {
    return this.openWindow('stranger', undefined, { isSecret: true });
  }

  /**
   * One job from start to finish. A failure is kept for the end of the journey, with a
   * picture and a recording of this job, and the next job starts from Home.
   */
  async job(name: string, desk: Desk, body: () => Promise<void>): Promise<void> {
    this.jobCount += 1;
    const file = `${String(this.jobCount).padStart(2, '0')}-${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 60)}`;
    let hasFailed = false;
    for (const window of this.windows) await window.startRecording();
    try {
      await base.step(name, async () => {
        if (this.hasJustFailed) {
          for (const window of this.desks.values()) await window.startAgain();
        }
        await body();
        await desk.inspect();
        const found = this.takeFound();
        if (found.length > 0) throw new Error(found.join(this.isPrivate ? '; ' : '\n'));
      });
    } catch (error) {
      hasFailed = true;
      const told = placeAndMessage(error, this.isPrivate);
      const failure = [`✘ ${file}`, told, ...this.takeFound()].join('\n');
      this.failures.push(failure);
      // At once, because the journey goes on for minutes.
      process.stdout.write(`${failure}\n\n`);
      await this.keepPicture(desk, `${file}.png`);
    }
    this.hasJustFailed = hasFailed;
    for (const window of this.windows) {
      const path = this.testInfo.outputPath(`${file}-${window.name}.zip`);
      if (await window.stopRecording(hasFailed ? path : undefined)) {
        this.testInfo.attachments.push({
          name: `trace ${file} ${window.name}`,
          contentType: 'application/zip',
          path,
        });
      }
    }
    if (process.env.SHOTS && !this.isPrivate) {
      const { title, project } = this.testInfo;
      const folder = title.replace(/[^a-z]+/gi, '-').toLowerCase();
      await desk.shoot(`artifacts/live/${folder}/${project.name}/${file}.png`);
    }
  }

  /** Ends all sessions, then says everything that went wrong. */
  async close(): Promise<void> {
    for (const desk of this.desks.values()) {
      try {
        await desk.signOut();
      } catch (error) {
        this.failures.push(`✘ signing out ${desk.name}\n${String(error)}`);
      }
    }
    for (const window of this.windows) await window.page.context().close();
    if (this.failures.length === 0) return;
    const count = `${this.failures.length} of ${this.jobCount} jobs failed`;
    throw new Error([count, ...this.failures].join('\n\n'));
  }

  /** What is wrong with the screens since the last time, and on a private one no more. */
  private takeFound(): string[] {
    const found = this.windows.flatMap((window) => window.takeFound());
    return this.isPrivate ? found.map((text) => text.split('\n')[0]!) : found;
  }

  private async keepPicture(desk: Desk, name: string) {
    if (this.isPrivate) return;
    const path = this.testInfo.outputPath(name);
    await desk.shoot(path);
    this.testInfo.attachments.push({ name, contentType: 'image/png', path });
  }

  /** The device of the project, as in the other specs. */
  private deviceOptions(): BrowserContextOptions {
    const { viewport, isMobile, hasTouch, userAgent, baseURL, locale } =
      this.testInfo.project.use;
    return { viewport, isMobile, hasTouch, userAgent, baseURL, locale };
  }

  /** Signs in as a person does, in a window of its own that is closed again. */
  private async sessionOf(role: Role) {
    for (const name of [`E2E_USER_${role.toUpperCase()}`, `E2E_PW_${role.toUpperCase()}`])
      if (!process.env[name]) throw new Error(`${name} is not set`);
    const context = await this.browser.newContext(this.deviceOptions());
    try {
      context.setDefaultTimeout(PATIENCE);
      await signIn(await context.newPage(), role);
      return await context.storageState();
    } catch {
      // Not the error itself: its log can hold what was typed.
      throw new Error(`Signing in as ${role} did not end on Home`);
    } finally {
      await context.close();
    }
  }

  private async openWindow(
    name: string,
    storageState: BrowserContextOptions['storageState'],
    { isSecret = false } = {}
  ): Promise<Desk> {
    const context = await this.browser.newContext({
      ...this.deviceOptions(),
      storageState: storageState ?? { cookies: [], origins: [] },
    });
    context.setDefaultTimeout(PATIENCE);
    // The name of its recording as well: `front_desk`, `front_desk-2`, `front_desk-3`.
    const same = this.windows.filter((window) => window.name.startsWith(name)).length;
    const ownName = same === 0 ? name : `${name}-${same + 1}`;
    const recording =
      isSecret || this.isPrivate ? null : { screenshots: true, snapshots: same === 0 };
    const desk = new Desk(await context.newPage(), context, ownName, recording);
    this.windows.push(desk);
    await desk.startRecording();
    if (storageState) await desk.lookAtHome();
    return desk;
  }
}

/** One browser window. It notes what is wrong with every screen it comes to. */
export class Desk {
  private home?: Frame;
  private readonly waitingFor = new Set<Request>();
  private readonly found: string[] = [];
  /** So that one fault of a screen is told once, not by every job that passes it. */
  private readonly told = new Set<string>();
  private expected: RegExp[] = [];
  private isTracing = false;
  private isRecording = false;
  /** Something was opened or sent since the recording started. */
  private wasUsed = false;

  constructor(
    readonly page: Page,
    private readonly context: BrowserContext,
    readonly name: string,
    /** `null` is never recorded. */
    private readonly recording: { screenshots: boolean; snapshots: boolean } | null
  ) {
    this.watch(page);
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  /** A row of whatever table is on screen. */
  row(text: string | RegExp): Locator {
    return this.main.getByRole('row').filter({ hasText: text });
  }

  button(name: string | RegExp): Locator {
    return this.page.getByRole('button', { name, exact: typeof name === 'string' });
  }

  dialog(name: string | RegExp): Locator {
    return this.page.getByRole('dialog', { name });
  }

  /** By its address, as from a bookmark. */
  async open(path: string, title: string | RegExp): Promise<void> {
    await this.isQuiet();
    await this.page.goto(path);
    await this.arrive(title);
  }

  /** Through the main menu, which a phone has behind a button. */
  async menu(
    label: string,
    title: string | RegExp = label === 'Home' ? HOME_TITLE : label
  ): Promise<void> {
    await this.isQuiet();
    const link = (await openMenu(this.page)).getByRole('link', {
      name: entryName(label),
      exact: true,
    });
    await link.click();
    await this.arrive(title);
  }

  /** With one of the buttons beside the title of Home. */
  async start(label: string, title: string): Promise<void> {
    await this.isQuiet();
    await this.page.goto('/');
    await this.main.getByRole('link', { name: label, exact: true }).click();
    await this.arrive(title);
  }

  /** Clicks a link and waits for the screen it leads to. */
  async follow(link: Locator, title: string | RegExp): Promise<void> {
    await this.isQuiet();
    await link.click();
    await this.arrive(title);
  }

  /** The screen with this title is there, and nothing is wrong with it. */
  async arrive(title: string | RegExp): Promise<void> {
    const heading = this.page.getByRole('heading', {
      level: 1,
      name: title,
      exact: typeof title === 'string',
    });
    await expect(heading).toBeVisible({ timeout: PATIENCE });
    await this.inspect();
  }

  /** The menu and the header are where they are on Home, and nothing is too wide. */
  async inspect(): Promise<void> {
    await this.isQuiet();
    if (await this.page.getByRole('banner').isVisible()) {
      await this.page.evaluate(() => window.scrollTo(0, 0));
      await this.note('the menu and the header are not where they are on Home', () =>
        expect
          .poll(async () => {
            const { headingTop, ...rest } = await this.page.evaluate(frame);
            // The card about a person has its title further in.
            return { ...rest, headingTop: headingTop ?? this.home?.headingTop };
          })
          .toEqual(this.home)
      );
    }
    await this.note('the screen scrolls sideways', () =>
      expect(() => expectNoSidewaysScroll(this.page)).toPass({ timeout: 15_000 })
    );
    await this.note('an amount is broken over two lines', () =>
      expectWholeAmounts(this.page)
    );
    await this.note('a value is missing in a text', async () =>
      expect(await this.page.locator('body').innerText()).not.toMatch(
        /\b(undefined|null|NaN|Invalid Date)\b|\[object /
      )
    );
  }

  /** No answer is awaited: leaving earlier is an error in WebKit, not in the app. */
  async isQuiet(): Promise<void> {
    await expect
      .poll(() => [...this.waitingFor].map((request) => request.url()), {
        message: 'answers still awaited',
        timeout: PATIENCE,
      })
      .toEqual([]);
  }

  /** While `body` runs, an address like this may be refused or missing. */
  async expecting(address: RegExp, body: () => Promise<void>): Promise<void> {
    this.expected.push(address);
    try {
      await body();
      await this.isQuiet();
    } finally {
      this.expected = this.expected.filter((other) => other !== address);
    }
  }

  takeFound(): string[] {
    return this.found.splice(0);
  }

  async lookAtHome(): Promise<void> {
    await this.page.goto('/');
    await expect(homeTitle(this.page)).toBeVisible({ timeout: PATIENCE });
    this.home = await this.page.evaluate(frame);
    await this.inspect();
  }

  /** Whatever was open or half done is left behind. */
  async startAgain(): Promise<void> {
    await this.page.goto('/');
    await this.takeFound();
  }

  async signOut(): Promise<void> {
    await this.page.goto('/');
    await this.isQuiet();
    if (/\/login/.test(this.page.url())) return;
    await (await openMenu(this.page)).getByRole('button', { name: 'Sign out' }).click();
    await expect(this.page).toHaveURL(/\/login/);
  }

  async shoot(path: string): Promise<void> {
    const { width } = this.page.viewportSize()!;
    // Browsers cannot take a picture taller than 32,767 px, and nobody looks that far.
    const tall = await this.page.evaluate(() => document.documentElement.scrollHeight);
    const clip = { x: 0, y: 0, width, height: Math.min(tall, 8000) };
    await this.page.screenshot({ path, fullPage: true, clip });
  }

  async startRecording(): Promise<void> {
    if (!this.recording || this.isRecording) return;
    if (this.isTracing) await this.context.tracing.startChunk();
    else await this.context.tracing.start(this.recording);
    this.isTracing = true;
    this.isRecording = true;
    this.wasUsed = false;
  }

  /**
   * Without a path the recording is thrown away, as is one in which nothing happened.
   * Says whether there is a file.
   */
  async stopRecording(path?: string): Promise<boolean> {
    if (!this.isRecording) return false;
    this.isRecording = false;
    const isKept = path !== undefined && this.wasUsed;
    await this.context.tracing.stopChunk(isKept ? { path } : {});
    return isKept;
  }

  private async note(what: string, check: () => Promise<void>) {
    try {
      await check();
    } catch (error) {
      this.tell(`${what}\n${(error as Error).message}`, what);
    }
  }

  private tell(message: string, what = message) {
    const { pathname } = new URL(this.page.url());
    const screen = pathname.replace(/\d+/g, '[id]');
    const key = `${screen} ${what}`;
    if (this.told.has(key)) return;
    this.told.add(key);
    this.found.push(`${this.name} on ${pathname}: ${message}`);
  }

  private watch(page: Page) {
    page.on('pageerror', (error) => this.tell(`error in the page: ${error.message}`));
    page.on('console', (message) => {
      // The answer itself is looked at below.
      const isAnswer = message.text().startsWith('Failed to load resource');
      if (message.type() === 'error' && !isAnswer) {
        this.tell(`error in the console: ${message.text()}`);
      }
    });
    page.on('request', (request) => {
      this.wasUsed = true;
      this.waitingFor.add(request);
    });
    page.on('requestfinished', (request) => this.waitingFor.delete(request));
    page.on('requestfailed', (request) => {
      this.waitingFor.delete(request);
      const reason = request.failure()?.errorText ?? '';
      // The browser gives up what it no longer needs, and a file is saved elsewhere.
      if (/abort|cancell?ed|interrupted/i.test(reason)) return;
      this.tell(`${request.method()} ${pathOf(request)} failed: ${reason}`);
    });
    page.on('response', (response) => {
      const status = response.status();
      // Next.js does not always read what it asked for in advance to its end.
      if (isInAdvance(response.request())) this.waitingFor.delete(response.request());
      if (status < 400) return;
      const path = pathOf(response.request());
      if (status < 500 && this.expected.some((address) => address.test(path))) return;
      this.tell(`${response.request().method()} ${path} answered ${status}`);
    });
  }
}

/** What went wrong, and the lines of these files that led there. */
function placeAndMessage(error: unknown, isPrivate: boolean): string {
  const { message, stack = '' } = error as Error;
  const places = stack.match(/live-(product-steps|[a-z]+\.spec)\.ts:\d+/g) ?? [];
  // Playwright tells every attempt of a click; the first ones say why. What it saw on the
  // screen comes after the first line.
  const lines = message.split('\n').slice(0, isPrivate ? 1 : 25);
  const text = lines.join('\n');
  return [text, `at ${[...new Set(places)].join(' < ')}`].join('\n');
}

/** For a link that is only on screen, also when the answer leads elsewhere. */
function isInAdvance(request: Request): boolean {
  const first = request.redirectedFrom();
  return first ? isInAdvance(first) : 'next-router-prefetch' in request.headers();
}

function pathOf(request: Request): string {
  const { pathname, search } = new URL(request.url());
  return pathname + search;
}
