'use client';

import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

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
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-xl bg-white p-4 text-ink shadow-2xl backdrop:bg-ink/50 md:p-6"
    >
      <h2 id={titleId} className="mb-4">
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
