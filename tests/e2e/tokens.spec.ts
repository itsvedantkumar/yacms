import { expectOnScale, expectWholeAmounts } from './checks';
import { test } from './fixtures';
import { openScreen, SCREENS } from './screens';

for (const screen of SCREENS) {
  test(`${screen.name} uses only sizes of the design and breaks no amount`, async ({
    openAs,
  }) => {
    const page = await openAs(screen.role);
    await openScreen(page, screen);
    await expectOnScale(page);
    await expectWholeAmounts(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await expectWholeAmounts(page);
  });
}
