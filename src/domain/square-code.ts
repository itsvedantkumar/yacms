import { encode } from 'uqr';

/** A text as a code for a phone's camera (QR): the dark squares of a drawing `size` wide. */
export function squareCode(text: string): { size: number; path: string } {
  const { size, data } = encode(text, { ecc: 'M', border: 0 });
  const squares = data.flatMap((row, y) =>
    row.flatMap((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : []))
  );
  return { size, path: squares.join('') };
}
