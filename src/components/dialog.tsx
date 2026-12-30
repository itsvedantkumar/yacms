'use client';

import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { dialogClass } from './dialog-class';

type Props = { title: string; onClose: () => void; children: ReactNode };

/**
 * A window over the page, open for as long as it is rendered:
 * `{isOpen && <Dialog title="…" onClose={() => setIsOpen(false)}>…</Dialog>}`.
 * The browser keeps the focus inside, closes it on Escape and gives the focus back.
 */
export function Dialog({ title, onClose, children }: Props) {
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
      className={`${dialogClass} backdrop:bg-ink/50`}
    >
      <h2 id={titleId} className="mb-4 text-title">
        {title}
      </h2>
      {children}
    </dialog>,
    document.body
  );
}

/** The last row of a dialog: the action and a way out. Side by side when they fit. */
export function DialogButtons({ children }: { children: ReactNode }) {
  return <div className="grid gap-2 pt-1 sm:grid-cols-2">{children}</div>;
}
