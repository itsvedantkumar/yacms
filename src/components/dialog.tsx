'use client';

import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { dialogClass } from './dialog-class';
import { Icon } from './icon';

type Props = {
  title: ReactNode;
  /** `quiet` where something below it is larger, such as the amount to collect. */
  titleLook?: 'plain' | 'quiet';
  /** For one short question: 420 px. */
  isNarrow?: boolean;
  onClose: () => void;
  children: ReactNode;
};

/**
 * A window over the page, open for as long as it is rendered:
 * `{isOpen && <Dialog title="…" onClose={() => setIsOpen(false)}>…</Dialog>}`.
 * The browser keeps the focus inside, closes it on Escape and gives the focus back.
 * Left out when the page is printed.
 */
export function Dialog({
  title,
  titleLook = 'plain',
  isNarrow = false,
  onClose,
  children,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // Outside the page's own form, because a form cannot hold another one.
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Leaving the browser's window for choosing a file is told here too.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      // Chrome closes it on a second Escape without asking, also when `onClose` kept it.
      onClose={() => {
        if (ref.current?.open === false) ref.current.showModal();
      }}
      className={`${dialogClass} ${isNarrow ? 'max-w-dialog' : 'max-w-lg'} backdrop:bg-ink/45 print:hidden`}
    >
      <h2
        id={titleId}
        className={`pr-10 wrap-anywhere ${titleLook === 'quiet' ? 'text-body font-medium text-quiet' : 'mb-4'}`}
      >
        {title}
      </h2>
      {children}
      {/* Last, so that the window starts with its first box and not with leaving it. */}
      <button
        type="button"
        aria-label="Close this window"
        onClick={onClose}
        className="absolute top-3 right-3 z-2 grid size-control place-items-center rounded-full text-quiet hover:bg-line-soft hover:text-ink"
      >
        <Icon name="close" />
      </button>
    </dialog>,
    document.body
  );
}

/** The last row of a dialog: the action and a way out. Side by side when they fit. */
export function DialogButtons({ children }: { children: ReactNode }) {
  return <div className="grid gap-2 pt-1 sm:grid-cols-2">{children}</div>;
}
