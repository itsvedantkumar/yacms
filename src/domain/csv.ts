type Cell = string | number | null;

/**
 * A CSV file that Excel opens with the right letters. Texts that a spreadsheet would
 * run as a formula get a `'` in front; numbers are written as they are, so that a
 * refund stays a number that can be added up.
 */
export function toCsv(header: string[], rows: Cell[][]): string {
  const lines = [header, ...rows].map((cells) => cells.map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function csvCell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  // Spreadsheets skip white space in front of a formula.
  const text = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
