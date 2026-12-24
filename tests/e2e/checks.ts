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
  // Less than zero where the page is short: the width kept free for the scroll bar.
  expect(extra).toBeLessThanOrEqual(0);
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
  const scale = (pattern: RegExp) =>
    [...names]
      .filter((name) => pattern.test(name))
      .map((name) => parseFloat(root.getPropertyValue(name)));
  const textSizes = scale(/^--text-(?!paper-)[a-z]+$/);
  const paperSizes = scale(/^--text-paper-[a-z]+$/);
  const corners = scale(/^--radius-[a-z]+$/);
  const [control] = scale(/^--spacing-control$/);
  // Radio buttons and tick boxes have one size of their own.
  const controls =
    '[data-button], select, input:not([type=radio], [type=checkbox], [type=hidden])';

  const found: string[] = [];
  if (!control || !textSizes.length || !corners.length) found.push('No tokens found');
  // The portal is the badge of `next dev`.
  const all = document.body.querySelectorAll<HTMLElement>('*:not(nextjs-portal)');
  for (const element of all) {
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    const style = getComputedStyle(element);
    const report = (what: string) =>
      found.push(
        `${what}: <${element.localName} class="${element.getAttribute('class') ?? ''}"> ${(element.textContent ?? '').trim().slice(0, 40)}`
      );

    const size = parseFloat(style.fontSize);
    const isPaper = element.closest('[data-paper]') && paperSizes.includes(size);
    if (!isPaper && !textSizes.includes(size)) report(`text of ${size}px`);

    const { width, height } = element.getBoundingClientRect();
    const radius = parseFloat(style.borderTopLeftRadius);
    const isRound = radius >= Math.min(width, height) / 2;
    if (radius > 0 && !isRound && !corners.includes(radius)) {
      report(`corner of ${radius}px`);
    }
    if (element.matches(controls) && element.offsetHeight !== control) {
      report(`control ${element.offsetHeight}px high`);
    }
  }
  return found;
}
