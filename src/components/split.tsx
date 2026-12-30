import type { ReactNode } from 'react';
import { BackToList } from './back-to-list';

type Props = {
  /** The main part: a list, or the boxes of a form. Its blocks are cards. */
  children: ReactNode;
} & (
  | {
      /** Without room beside the content, the pane stands below it: forms and records. */
      mode: 'stack';
      /** The inside of one card. */
      pane: ReactNode;
      /** Or above it, for a record whose pane says what it is and what comes next. */
      paneFirst?: boolean;
    }
  | {
      /**
       * A home screen or a patient: a narrower column with cards of its own, which scrolls
       * with the page. Without room all cards stand below each other, and one with
       * `data-first` before the others.
       */
      mode: 'aside';
      pane: ReactNode;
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
 * Two columns once the page has 58rem for both. The right one is a card of 380 px that is
 * always in view. Goes into a `Page`, directly or in the one `<form>` around it.
 */
export function Split(props: Props) {
  const { children, pane, mode } = props;
  if (mode === 'aside') {
    return (
      <div
        data-split
        className="flex flex-col gap-gap split-aside print:block beside:grid beside:grid-cols-content-aside beside:items-start"
      >
        <div className="page-blocks">{children}</div>
        <div className="page-blocks print:mt-5">{pane}</div>
      </div>
    );
  }
  if (mode === 'compare') {
    return (
      <div
        data-split
        className="flex flex-col gap-gap print:block beside:grid beside:grid-cols-compare beside:items-start"
      >
        <div data-card className="card print:mb-5">
          <div className="card-body page-blocks">{pane}</div>
        </div>
        <div className="min-w-0">
          <div className="page-blocks beside:pane-view">{children}</div>
        </div>
      </div>
    );
  }
  const isFirst = mode === 'stack' && props.paneFirst;
  const isSheet = mode === 'sheet' && Boolean(pane);
  const isEmpty = mode === 'sheet' && !pane;
  const side = (
    <div
      data-sheet={isSheet || undefined}
      className={`min-w-0 beside:col-start-2 beside:row-start-1 beside:block ${isFirst ? 'print:mb-5' : 'print:mt-5'} ${isEmpty ? 'hidden' : ''}`}
    >
      <div className="beside:pane-view">
        {mode === 'sheet' && isSheet && <BackToList href={props.listHref} />}
        <div data-card className="card">
          <div className="card-body page-blocks">
            {isEmpty ? <p className="text-quiet">{props.hint}</p> : pane}
          </div>
        </div>
      </div>
    </div>
  );
  return (
    <div
      data-split
      className="flex flex-col gap-gap print:block beside:grid beside:grid-cols-content-pane"
    >
      {isFirst && side}
      <div className="min-w-0 page-blocks beside:col-start-1 beside:row-start-1">
        {children}
      </div>
      {!isFirst && side}
    </div>
  );
}
