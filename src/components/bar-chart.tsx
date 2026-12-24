type Bar = {
  /** Below the bar, such as "Thu". */
  label: string;
  value: number;
  /** The value above the bar, as short as it can be: "27.4k". */
  text: string;
};

const PLOT_HEIGHT = 200;
/** For the text above and below the bars. */
const TEXT_HEIGHT = 24;
/** A day without money still shows a line. */
const HAIRLINE = 1;
/** Between two bars, as part of the width of one. */
const GAP = 0.28;

/**
 * One bar for each day, the last one being now. Widths are percentages and heights are
 * pixels, so that it fills its box while the text keeps its size.
 */
export function BarChart({ caption, bars }: { caption: string; bars: Bar[] }) {
  const highest = Math.max(1, ...bars.map(({ value }) => value));
  const barWidth = 100 / (bars.length + GAP * (bars.length - 1));
  return (
    <div className="relative">
      <svg
        aria-hidden="true"
        width="100%"
        height={PLOT_HEIGHT + 2 * TEXT_HEIGHT}
        className="block"
      >
        {bars.map(({ label, value, text }, i) => {
          const left = i * barWidth * (1 + GAP);
          const middle = `${left + barWidth / 2}%`;
          const height = Math.max(HAIRLINE, (value / highest) * PLOT_HEIGHT);
          const top = TEXT_HEIGHT + PLOT_HEIGHT - height;
          return (
            <g key={label} textAnchor="middle" className="text-small tabular-nums">
              <text x={middle} y={top - 8} className="fill-ink font-semibold">
                {text}
              </text>
              <rect
                x={`${left}%`}
                y={top}
                width={`${barWidth}%`}
                height={height}
                rx={4}
                className={i === bars.length - 1 ? 'fill-accent' : 'fill-accent-soft'}
              />
              <text x={middle} y={TEXT_HEIGHT + PLOT_HEIGHT + 18} className="fill-quiet">
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <tbody>
            {bars.map(({ label, text }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
