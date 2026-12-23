export function DemoBanner() {
  if (process.env.DEMO_BANNER !== '1') return null;
  return (
    <aside className="border-b border-warn-line bg-warn-tint px-3 py-1 text-center text-[14px]/5 text-warn md:py-1.5 md:text-[15px]/5 print:hidden">
      Demo. Do not enter real patient details.
    </aside>
  );
}
