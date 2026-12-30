'use client';

import Link from 'next/link';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Icon } from './icon';

type Toast = {
  id: number;
  text: string;
  /** One thing to do with what was just done: "Print bill". */
  link?: { href: string; label: string };
};
type Say = (text: string, link?: Toast['link']) => void;

const SHOWN_MS = 10_000;
/** On a phone it appears where the button just was: a double tap must not press it. */
const DEAF_MS = 500;
const ToastContext = createContext<Say>(() => {});

/** Says that something was done, from anywhere below the `ToastProvider`. */
export const useToast = () => useContext(ToastContext);

/** Around all of the app, so that what it says outlives a refresh and the next screen. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const say = useCallback<Say>((text, link) => {
    setToast((last) => ({ id: (last?.id ?? 0) + 1, text, link }));
  }, []);
  return (
    <ToastContext value={say}>
      {children}
      <div
        role="status"
        data-toast
        className="fixed right-4 bottom-4 left-4 z-30 flex justify-end sm:left-auto lg:right-6 lg:bottom-6 print:hidden"
      >
        {toast && <Message key={toast.id} {...toast} onClose={() => setToast(null)} />}
      </div>
    </ToastContext>
  );
}

function Message({ text, link, onClose }: Toast & { onClose: () => void }) {
  const [isPointedAt, setIsPointedAt] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const isHeld = isPointedAt || hasFocus;
  const [isDeaf, setIsDeaf] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setIsDeaf(false), DEAF_MS);
    return () => clearTimeout(timer);
  }, []);
  // It stays while someone reads or reaches for it.
  useEffect(() => {
    if (isHeld) return;
    const timer = setTimeout(onClose, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isHeld, onClose]);
  return (
    <div
      onPointerEnter={() => setIsPointedAt(true)}
      onPointerLeave={() => setIsPointedAt(false)}
      onClickCapture={(event) => {
        if (!isDeaf) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onFocus={() => setHasFocus(true)}
      onBlur={() => setHasFocus(false)}
      className="flex min-w-0 items-center gap-3 rounded-lg bg-ink py-1 pr-1 pl-4 font-medium text-white shadow-pop max-sm:flex-1"
    >
      <span className="min-w-0 flex-1 py-2 wrap-anywhere tabular-nums">{text}</span>
      {link && (
        <Link
          href={link.href}
          className="flex min-h-control shrink-0 items-center underline underline-offset-3 focus-visible:outline-white"
        >
          {link.label}
        </Link>
      )}
      <button
        type="button"
        aria-label="Close this message"
        onClick={onClose}
        className="grid size-control shrink-0 place-items-center rounded-md -outline-offset-4 focus-visible:outline-white"
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
