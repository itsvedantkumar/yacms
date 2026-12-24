import { expectOnScale } from './checks';
import { test } from './fixtures';
import { openScreen, SCREENS } from './screens';

for (const screen of SCREENS) {
  test(`${screen.name} uses only sizes of the design`, async ({ openAs }) => {
    const page = await openAs(screen.role);
    await openScreen(page, screen);
    await expectOnScale(page);
  });
}
