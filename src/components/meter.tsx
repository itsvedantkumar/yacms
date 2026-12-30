/** How much of something is taken. The words beside it say the same. */
export function Meter({ part, onColour }: { part: number; onColour?: boolean }) {
  const width = `${Math.min(1, Math.max(0, part)) * 100}%`;
  return (
    <span
      aria-hidden="true"
      className={`block h-1.5 overflow-hidden rounded-full print:hidden ${onColour ? 'bg-white/30' : 'bg-tint'}`}
    >
      <span
        style={{ width }}
        className={`block h-full rounded-full ${onColour ? 'bg-white' : 'bg-accent'}`}
      />
    </span>
  );
}
