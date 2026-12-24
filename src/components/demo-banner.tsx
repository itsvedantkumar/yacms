export function DemoBanner() {
  return process.env.DEMO_BANNER === '1' ? <DemoStrip /> : null;
}

/** The banner itself, for the style guide of a clinic that is not a demo. */
export function DemoStrip() {
  return (
    <aside className="border-b border-warn-line bg-warn-tint px-gutter py-1 text-center text-small text-warn print:hidden">
      Demo. Do not enter real patient details.
    </aside>
  );
}
