export function DemoBanner() {
  if (process.env.DEMO_BANNER !== '1') return null;
  return (
    <aside className="border-b border-warn-line bg-warn-tint px-gutter py-1 text-center text-small text-warn print:hidden">
      Demo. Do not enter real patient details.
    </aside>
  );
}
