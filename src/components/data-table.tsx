import Link from 'next/link';
import type { Key, ReactNode } from 'react';
import { CardHead } from './card-head';

export type Column<Row> = {
  header: string;
  cell: (row: Row) => ReactNode;
  /** Right-aligned with even digits: amounts and counts. */
  isNumber?: boolean;
  /** For long texts: on a phone the value stands below its label, over the full width. */
  isLong?: boolean;
  /** For a button or a status that says itself what it is: the heading is only read out. */
  isHeaderHidden?: boolean;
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
  /** For rows that open a dialog: their first cell is a button with `rowLinkClass`. */
  opensDialog?: (row: Row) => boolean;
  /** The row whose details are open beside the table. */
  isCurrent?: (row: Row) => boolean;
  /** Cancelled or removed rows are struck through. */
  isStruck?: (row: Row) => boolean;
  /** Shown instead of the table when there are no rows: an `EmptyState`. */
  empty: ReactNode;
  /** The name of the card. Without one the table starts with its headings. */
  title?: string;
  /** A few quiet words right of the title. */
  note?: ReactNode;
  /** Buttons right of the title. */
  actions?: ReactNode;
  /** Below the rows: "See all". */
  more?: ReactNode;
};

/** What opens a row: ink, never blue, and all of the row can be pressed. */
export const rowLinkClass = 'row-link font-medium';

const ROW =
  'break-inside-avoid border-t border-line phone:block phone:px-gutter phone:py-3';
const CELL =
  'text-left wide:h-row wide:px-2.5 wide:py-1.5 phone:py-0.5 first:font-medium';
/** On a phone: the label on the left and a short value on the right. */
const SHORT = 'phone:flex phone:justify-between phone:gap-4 phone:not-first:text-right';
const LONG = 'phone:block';
const NUMBER = 'tabular-nums wide:text-right wide:whitespace-nowrap';
/** The text starts where the text around the table starts. */
const EDGE = 'wide:first:pl-gutter wide:last:pr-gutter';

/** Without its value in this row, a cell would leave a lone label on a phone. */
const isBlank = (content: ReactNode) =>
  content === null || content === undefined || content === false || content === '';

/**
 * A table in a card of its own, which becomes a list of labelled blocks on a phone; the
 * labels are drawn by globals.css. Inside another card its lines run to the edges of that
 * one. Use it in a server component, or in a client one that owns the rows.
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
  opensDialog,
  isCurrent,
  isStruck,
  empty,
  title,
  note,
  actions,
  more,
}: Props<Row>) {
  const head = <CardHead {...{ title, note, actions }} />;
  if (rows.length === 0) {
    if (!title) return empty;
    return (
      <section data-card className="card">
        {head}
        {empty && <div className="card-body">{empty}</div>}
      </section>
    );
  }
  const hasTotals = columns.some((column) => !isBlank(column.total));

  function rowLook(row: Row): string {
    const opens = rowHref || opensDialog?.(row);
    return [
      ROW,
      opens && 'linked-row',
      isCurrent?.(row) ? 'bg-tint' : opens && 'hover:bg-hover',
      isStruck?.(row) && 'text-quiet',
    ]
      .filter(Boolean)
      .join(' ');
  }
  return (
    <section data-card data-table className="card">
      {head}
      <div className="overflow-x-auto first:rounded-t-card last:rounded-b-card print:overflow-visible">
        <table role="table" className="w-full border-collapse phone:block">
          <caption className="sr-only">{caption}</caption>
          <thead role="rowgroup" className="phone:sr-only">
            <tr role="row" className={title ? 'border-t border-line' : ''}>
              {columns.map(({ header, isNumber, isHeaderHidden, className = '' }) => (
                <th
                  key={header}
                  role="columnheader"
                  scope="col"
                  className={`h-9.5 px-2.5 text-small font-medium text-quiet ${EDGE} ${isNumber ? 'text-right' : 'text-left'} ${className}`}
                >
                  {isHeaderHidden ? <span className="sr-only">{header}</span> : header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody
            role="rowgroup"
            className={`phone:block ${title ? '' : 'phone:*:first:border-t-0'}`}
          >
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                role="row"
                aria-current={isCurrent?.(row) ? 'true' : undefined}
                className={rowLook(row)}
              >
                {columns.map((column, i) => {
                  const { header, cell, isNumber, isLong, className = '' } = column;
                  const content = cell(row);
                  return (
                    <td
                      key={header}
                      role="cell"
                      data-label={column.isHeaderHidden ? undefined : header}
                      className={`${CELL} ${EDGE} ${isLong ? LONG : SHORT} ${isNumber ? NUMBER : ''} ${isBlank(content) ? 'phone:hidden' : ''} ${className}`}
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
                            className={rowLinkClass}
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
              <tr role="row" className={`${ROW} font-semibold`}>
                {columns.map(({ header, total, isNumber, isLong, className = '' }) => (
                  <td
                    key={header}
                    role="cell"
                    data-label={header}
                    // On the cells, because the line of the row above would win over the foot's.
                    className={`${CELL} ${EDGE} ${isLong ? LONG : SHORT} wide:border-t wide:border-line-strong ${isNumber ? NUMBER : ''} ${isBlank(total) ? 'phone:hidden' : ''} ${className}`}
                  >
                    {total}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {more && (
        <div className="border-t border-line px-gutter py-1 print:hidden">{more}</div>
      )}
    </section>
  );
}
