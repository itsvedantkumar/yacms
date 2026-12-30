import { isPublicDemo } from '@/domain/demo';

/** Above the pages that open without a login. Signed in, the menu says it (`demoLine`). */
export function DemoBanner() {
  return process.env.DEMO_BANNER === '1' ? <DemoStrip isPublic={isPublicDemo()} /> : null;
}

/** The banner itself, for the style guide of a clinic that is not a demo. */
export function DemoStrip({ isPublic = false }: { isPublic?: boolean }) {
  return (
    <aside className="border-b border-warn-line bg-warn-tint px-gutter py-1 text-center text-small text-warn print:hidden">
      {isPublic
        ? 'Public demo. Everything here is made up and erased every night.'
        : 'Demo. Do not enter real patient details.'}
    </aside>
  );
}

/** Below the name of the clinic in the menu, in a demo. */
export function demoLine(): string | null {
  if (process.env.DEMO_BANNER !== '1') return null;
  return isPublicDemo()
    ? 'Public demo, erased every night.'
    : 'Demo. Do not enter real patient details.';
}
