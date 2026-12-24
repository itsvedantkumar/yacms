import type { ReactNode } from 'react';
import { BackToList } from './back-to-list';

type Props = {
  /** The main part: a list, or the boxes of a form. Has the margins of a `Page`. */
  children: ReactNode;
} & (
  | {
      /** Without room beside the content, the pane stands below it: forms and records. */
      mode: 'stack';
      pane: ReactNode;
    }
  | {
      /** Without room, an open pane takes the place of the whole list. */
      mode: 'sheet';
      /** The details of the chosen row, or `null` while none is chosen. */
      pane: ReactNode;
      /** The address of the list without a chosen row. */
      listHref: string;
      /** Stands in the empty pane: "Choose a visit to see its fee here." */
      hint: string;
    }
);

/** Between the content and a pane that stands below it. */
const LINE_ABOVE = { stack: 'border-t @5xl/main:border-t-0', sheet: '' };

/**
 * Two columns, the right one 400 px wide and always in view, once the page has 1024 px
 * for both. Goes into `<Page flush>`, directly or in the one `<form>` around it.
 */
export function Split(props: Props) {
  const { children, pane, mode } = props;
  const isSheet = mode === 'sheet' && Boolean(pane);
  const isEmpty = mode === 'sheet' && !pane;
  return (
    <div
      data-split
      className="flex flex-1 flex-col print:block @5xl/main:grid @5xl/main:grid-cols-content-pane"
    >
      <div className="min-w-0 page-blocks">{children}</div>
      <div
        data-sheet={isSheet || undefined}
        className={`min-w-0 flex-1 print:mt-5 border-line bg-page @5xl/main:block @5xl/main:border-l ${LINE_ABOVE[mode]} ${isEmpty ? 'hidden' : ''}`}
      >
        <div className="page-blocks @5xl/main:pane-view">
          {mode === 'sheet' && isSheet && <BackToList href={props.listHref} />}
          {isEmpty ? <p className="text-quiet">{props.hint}</p> : pane}
        </div>
      </div>
    </div>
  );
}
