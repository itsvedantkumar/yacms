import Link from 'next/link';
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
  /** On the heading and every cell, such as to leave the column out of a narrow table. */
  className?: string;
};

type Props<Row> = {
  /** What the table lists, for screen readers. */
  caption: string;
  /** The first column names the row; on a phone it is the heading of each block. */
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => Key;
  /**
   * Makes the whole row a link. Its text is the first cell, which must not hold a link
   * or button of its own; those in other cells still work.
   */
  rowHref?: (row: Row) => string;
  /** The row whose details are open beside the table. */
  isCurrent?: (row: Row) => boolean;
  /** Cancelled or removed rows are struck through. */
  isStruck?: (row: Row) => boolean;
  /** Inside a panel, dialog or column. Otherwise the table runs from edge to edge. */
  inset?: boolean;
  /** Shown instead of the table when there are no rows: an `EmptyState`. */
  empty: ReactNode;
};

const ROW = 'break-inside-avoid border-b border-line-soft phone:block phone:py-3';
const CELL =
  'text-left wide:h-row wide:px-3 wide:py-1.5 phone:py-0.5 phone:first:font-semibold';
/** On a phone: the label on the left and a short value on the right. */
const SHORT = 'phone:flex phone:justify-between phone:gap-4 phone:not-first:text-right';
const LONG = 'phone:block';
const NUMBER = 'tabular-nums wide:text-right wide:whitespace-nowrap';
/** The text starts where the text around the table starts, and the lines go further. */
const PAGE = {
  root: '-mx-gutter',
  row: 'phone:px-gutter',
  cell: 'wide:first:pl-gutter wide:last:pr-gutter',
};
const INSET: typeof PAGE = { root: '-mx-3', row: 'phone:px-3', cell: '' };

/** Without its value in this row, a cell would leave a lone label on a phone. */
const isBlank = (content: ReactNode) =>
  content === null || content === undefined || content === '';

/**
 * A table that becomes a list of labelled blocks on a phone; the labels are drawn by
 * globals.css. Use it in a server component, or in a client one that owns the rows.
 *
 * The roles are spelled out because browsers drop them when a table is not displayed
 * as one.
 */
export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  rowHref,
  isCurrent,
  isStruck,
  inset = false,
  empty,
}: Props<Row>) {
  if (rows.length === 0) return empty;
  const hasTotals = columns.some((column) => !isBlank(column.total));
  const edge = inset ? INSET : PAGE;

  function rowLook(row: Row): string {
    return [
      ROW,
      edge.row,
      rowHref && 'linked-row',
      isCurrent?.(row) ? 'bg-tint' : rowHref && 'hover:bg-page',
      isStruck?.(row) && 'text-quiet',
    ]
      .filter(Boolean)
      .join(' ');
  }
  return (
    <div
      data-table={inset ? undefined : ''}
      className={`overflow-x-auto print:overflow-visible ${edge.root}`}
    >
      <table role="table" className="w-full border-collapse phone:block">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup" className="phone:sr-only">
          <tr role="row" className="border-y border-line bg-page">
            {columns.map(({ header, isNumber, className = '' }) => (
              <th
                key={header}
                role="columnheader"
                scope="col"
                className={`h-9 px-3 text-small font-medium text-quiet ${edge.cell} ${isNumber ? 'text-right' : 'text-left'} ${className}`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="phone:block phone:border-t phone:border-line">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              role="row"
              aria-current={isCurrent?.(row) ? 'true' : undefined}
              className={rowLook(row)}
            >
              {columns.map(({ header, cell, isNumber, isLong, className = '' }, i) => {
                const content = cell(row);
                return (
                  <td
                    key={header}
                    role="cell"
                    data-label={header}
                    className={`${CELL} ${edge.cell} ${isLong ? LONG : SHORT} ${isNumber ? NUMBER : ''} ${isBlank(content) ? 'phone:hidden' : ''} ${className}`}
                  >
                    {/* Crosses out the value, not its label on a phone. */}
                    <div
                      className={`min-w-0 wrap-break-word ${isStruck?.(row) ? 'line-through' : ''}`}
                    >
                      {rowHref && i === 0 ? (
                        <Link
                          href={rowHref(row)}
                          // The list stays where it is while the pane beside it changes.
                          scroll={!isCurrent}
                          className="row-link font-semibold"
                        >
                          {content}
                        </Link>
                      ) : (
                        content
                      )}
                    </div>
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
            className="phone:block phone:border-t phone:border-line-strong print:table-row-group"
          >
            <tr role="row" className={`${ROW} ${edge.row} font-semibold`}>
              {columns.map(({ header, total, isNumber, isLong, className = '' }) => (
                <td
                  key={header}
                  role="cell"
                  data-label={header}
                  // On the cells, because the line of the row above would win over the foot's.
                  className={`${CELL} ${edge.cell} ${isLong ? LONG : SHORT} wide:border-t wide:border-line-strong ${isNumber ? NUMBER : ''} ${isBlank(total) ? 'phone:hidden' : ''} ${className}`}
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
