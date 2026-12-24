/** `PH/26-27/000024`, of a bill, receipt or admission. */
const RECORD_NO = /([A-Z]+\/\d\d-\d\d\/\d+)/;

/** A text whose bill, receipt and admission numbers never go over two lines. */
export function WholeNumbers({ children }: { children: string }) {
  return children.split(RECORD_NO).map((part, i) =>
    // The odd parts are the numbers.
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    )
  );
}
