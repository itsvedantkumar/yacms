type Props = {
  /** From `squareCode`. */
  code: { size: number; path: string };
  label: string;
  className: string;
};

/** A code for a phone's camera. It needs white around it. */
export function SquareCode({ code, label, className }: Props) {
  return (
    <svg
      viewBox={`0 0 ${code.size} ${code.size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={className}
    >
      <path d={code.path} />
    </svg>
  );
}
