import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Contrast, labels, names, roles and the other WCAG 2.1 AA rules axe can check. */
export async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const found = violations.flatMap(({ id, nodes }) =>
    nodes.map((node) => `${id}: ${node.target.join(' ')} (${node.failureSummary})`)
  );
  expect(found).toEqual([]);
}

/** Nothing on the page is wider than the screen. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(extra).toBe(0);
}

/** Every amount on the page stands on one line, together with its minus. */
export async function expectWholeAmounts(page: Page): Promise<void> {
  expect(await page.evaluate(brokenAmounts), 'amounts over two lines').toEqual([]);
}

/** Amounts that nobody can read, such as a minus above "₹300". Runs in the page. */
function brokenAmounts(): string[] {
  const broken: string[] = [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode as Text;
    // However the minus is written.
    const amounts = text.data.matchAll(/[-\u2010-\u2212\u2060]*₹[\d,.]*\d/g);
    for (const { 0: amount, index } of amounts) {
      const range = document.createRange();
      range.setStart(text, index);
      range.setEnd(text, index + amount.length);
      const lines = new Set([...range.getClientRects()].map(({ top }) => top));
      if (lines.size > 1) broken.push(amount);
    }
  }
  return broken;
}

type Box = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>;
export type Frame = Record<'menu' | 'header' | 'title', Box | null> & {
  /** `null` in the card about a person. */
  headingTop: number | undefined | null;
  font: string | null;
};

/** Where the frame of the page is, and how its title looks. Runs in the page. */
export function frame(): Frame {
  const boxOf = (part: string) => {
    const shown = [...document.querySelectorAll(`[data-shell=${part}]`)].find(
      (element) => element.getClientRects().length > 0
    );
    if (!shown) return null;
    const { x, y, width, height } = shown.getBoundingClientRect();
    return { x, y, width, height };
  };
  const heading = document.querySelector('[data-shell=title] h1');
  const { font, letterSpacing, color } = getComputedStyle(heading ?? document.body);
  const title = boxOf('title');
  return {
    menu: boxOf('menu') ?? boxOf('menu-button'),
    header: boxOf('header'),
    // It grows with a line below it, and on a phone with its buttons.
    title: title && { ...title, height: 0 },
    headingTop: document.querySelector('[data-shell=title][data-person]')
      ? null
      : heading?.getBoundingClientRect().top,
    font: heading && [font, letterSpacing, color].join(' '),
  };
}

/** Every text size, corner and control height is one of the tokens in globals.css. */
export async function expectOnScale(page: Page): Promise<void> {
  expect(await page.evaluate(offScale)).toEqual([]);
}

/** Runs in the page. Names each element that is off the scale, and what is wrong. */
function offScale(): string[] {
  const root = getComputedStyle(document.documentElement);
  const names = new Set<string>();
  const collect = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) for (const name of rule.style) names.add(name);
      if ('cssRules' in rule) collect(rule.cssRules as CSSRuleList);
    }
  };
  for (const sheet of document.styleSheets) collect(sheet.cssRules);
  const scale = (pattern: RegExp, styles = root) =>
    [...names]
      .filter((name) => pattern.test(name))
      .map((name) => parseFloat(styles.getPropertyValue(name)));
  const textSizes = scale(/^--text-(?!paper-)[a-z]+$/);
  // A small sheet has smaller ones.
  const paperSizes = new Map(
    [...document.querySelectorAll('[data-paper]')].map((paper) => [
      paper,
      scale(/^--text-paper-[a-z]+$/, getComputedStyle(paper)),
    ])
  );
  const corners = scale(/^--radius-[a-z]+$/);
  const [control] = scale(/^--spacing-control$/);
  const heights: Record<string, number | undefined> = {
    // The button in the row of a list.
    little: scale(/^--spacing-little$/)[0],
    // The button of the front page.
    large: scale(/^--spacing-large$/)[0],
  };
  // Radio buttons and tick boxes have one size of their own.
  const controls =
    '[data-button], select, input:not([type=radio], [type=checkbox], [type=hidden])';

  const found: string[] = [];
  if (!control || !textSizes.length || !corners.length) found.push('No tokens found');
  // Both are of Next.js: the badge of `next dev`, and what is read out after a click.
  const all = document.body.querySelectorAll<HTMLElement>(
    '*:not(nextjs-portal, next-route-announcer)'
  );
  for (const element of all) {
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    const style = getComputedStyle(element);
    const report = (what: string) =>
      found.push(
        `${what}: <${element.localName} class="${element.getAttribute('class') ?? ''}"> ${(element.textContent ?? '').trim().slice(0, 40)}`
      );

    const size = parseFloat(style.fontSize);
    const paper = element.closest('[data-paper]');
    const isPaper = paper && paperSizes.get(paper)!.includes(size);
    if (!isPaper && !textSizes.includes(size)) report(`text of ${size}px`);

    const box = element.getBoundingClientRect();
    const radius = parseFloat(style.borderTopLeftRadius);
    const isRound = radius >= Math.min(box.width, box.height) / 2;
    if (radius > 0 && !isRound && !corners.includes(radius)) {
      report(`corner of ${radius}px`);
    }
    const height = heights[element.dataset.size ?? ''] ?? control;
    if (element.matches(controls) && element.offsetHeight !== height) {
      report(`control ${element.offsetHeight}px high`);
    }
  }
  return found;
}
