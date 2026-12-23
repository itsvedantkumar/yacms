import type { Key, ReactNode } from 'react';

export type Column<Row> = {
  header: string;
  cell: (row: Row) => ReactNode;
  /** Right-aligned with even digits: amounts and counts. */
  isNumber?: boolean;
  /** For long texts: on a phone the value stands below its label, over the full width. */
  isLong?: boolean;
  /** For the last row, which appears when any column has a total. */
  total?: ReactNode;
};

type Props<Row> = {
  /** What the table lists, for screen readers. */
  caption: string;
  /** The first column names the row; on a phone it is the heading of each block. */
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => Key;
  /** Cancelled or removed rows are struck through. */
  isStruck?: (row: Row) => boolean;
  /** Shown instead of the table when there are no rows: an `EmptyState`. */
  empty: ReactNode;
};

const ROW =
  'break-inside-avoid border-line wide:border-t phone:block phone:border-t phone:px-4 phone:py-3 phone:first:border-t-0';
const CELL =
  'text-left font-normal wide:px-4 wide:py-3 wide:align-top print:px-2 print:py-1.5 phone:py-0.5 phone:before:text-small phone:before:text-quiet phone:before:content-[attr(data-label)] phone:first:font-semibold phone:first:before:hidden';
/** On a phone: the label on the left and a short value on the right. */
const SHORT =
  'phone:flex phone:justify-between phone:gap-4 phone:before:shrink-0 phone:not-first:text-right';
const LONG = 'phone:block';
const NUMBER = 'tabular-nums wide:text-right wide:whitespace-nowrap';
/** Without its value in this row, a cell would leave a lone label on a phone. */
const isBlank = (content: ReactNode) =>
  content === null || content === undefined || content === '';

/**
 * A table that becomes a list of labelled blocks on a phone. Use it in a server
 * component, or in a client one that owns the rows. Link the first cell to the record.
 *
 * The roles are spelled out because browsers drop them when a table is not displayed
 * as one.
 */
export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  isStruck,
  empty,
}: Props<Row>) {
  if (rows.length === 0) return empty;
  const hasTotals = columns.some((column) => !isBlank(column.total));
  return (
    <div className="overflow-x-auto rounded-[10px] border border-line bg-white print:overflow-visible print:text-[13px]/5 print:[--text-small--line-height:16px] print:[--text-small:12px]">
      <table role="table" className="w-full border-collapse phone:block">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup" className="phone:sr-only">
          <tr role="row">
            {columns.map(({ header, isNumber }) => (
              <th
                key={header}
                role="columnheader"
                scope="col"
                className={`px-4 py-3 text-small font-semibold text-quiet print:px-2 print:py-1.5 print:text-[13px]/5 ${isNumber ? 'text-right' : 'text-left'}`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="phone:block">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              role="row"
              className={`${ROW} ${isStruck?.(row) ? 'text-quiet line-through' : ''}`}
            >
              {columns.map(({ header, cell, isNumber, isLong }) => {
                const content = cell(row);
                return (
                  <td
                    key={header}
                    role="cell"
                    data-label={header}
                    className={`${CELL} ${isLong ? LONG : SHORT} ${isNumber ? NUMBER : ''} ${isBlank(content) ? 'phone:hidden' : ''}`}
                  >
                    <div className="min-w-0 wrap-break-word">{content}</div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        {hasTotals && (
          <tfoot
            role="rowgroup"
            // At the end of the list, not at the foot of every printed page.
            className="border-t border-edge phone:block print:table-row-group"
          >
            <tr role="row" className={`${ROW} font-semibold`}>
              {columns.map(({ header, total, isNumber, isLong }) => (
                <td
                  key={header}
                  role="cell"
                  data-label={header}
                  className={`${CELL} ${isLong ? LONG : SHORT} font-semibold ${isNumber ? NUMBER : ''} ${isBlank(total) ? 'phone:hidden' : ''}`}
                >
                  {total}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
