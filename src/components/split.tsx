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
      /** Or above it, for a record whose pane says what it is and what comes next. */
      paneFirst?: boolean;
    }
  | {
      /**
       * Two halves to compare: the pane, such as a photo, at the left or above on a phone,
       * and the content beside it, which stays in view.
       */
      mode: 'compare';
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

/**
 * Two columns, the right one 400 px wide and always in view, once the page has 1024 px
 * for both. Goes into `<Page flush>`, directly or in the one `<form>` around it.
 */
export function Split(props: Props) {
  const { children, pane, mode } = props;
  if (mode === 'compare') {
    return (
      <div
        data-split
        className="flex flex-1 flex-col print:block @5xl/main:grid @5xl/main:grid-cols-compare"
      >
        <div className="min-w-0 border-b border-line bg-page page-blocks @5xl/main:border-r @5xl/main:border-b-0 print:mb-5">
          {pane}
        </div>
        <div className="min-w-0">
          <div className="page-blocks @5xl/main:pane-view">{children}</div>
        </div>
      </div>
    );
  }
  const isFirst = mode === 'stack' && props.paneFirst;
  const isSheet = mode === 'sheet' && Boolean(pane);
  const isEmpty = mode === 'sheet' && !pane;
  // Between the content and a pane above or below it, which else fills the page.
  const place = isFirst
    ? 'border-b @5xl/main:border-b-0 print:mb-5'
    : `flex-1 print:mt-5 ${mode === 'stack' ? 'border-t @5xl/main:border-t-0' : ''}`;
  const side = (
    <div
      data-sheet={isSheet || undefined}
      className={`min-w-0 border-line bg-page @5xl/main:col-start-2 @5xl/main:row-start-1 @5xl/main:block @5xl/main:border-l ${place} ${isEmpty ? 'hidden' : ''}`}
    >
      <div className="page-blocks @5xl/main:pane-view">
        {mode === 'sheet' && isSheet && <BackToList href={props.listHref} />}
        {isEmpty ? <p className="text-quiet">{props.hint}</p> : pane}
      </div>
    </div>
  );
  return (
    <div
      data-split
      className="flex flex-1 flex-col print:block @5xl/main:grid @5xl/main:grid-cols-content-pane"
    >
      {isFirst && side}
      <div className="min-w-0 page-blocks @5xl/main:col-start-1 @5xl/main:row-start-1">
        {children}
      </div>
      {!isFirst && side}
    </div>
  );
}
