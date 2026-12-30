'use client';

import { useEffect, useSyncExternalStore } from 'react';

let searched = '';
const listeners = new Set<() => void>();

function tell(text: string) {
  searched = text;
  listeners.forEach((listener) => listener());
}

/** On the screen with the results: tells the search box at the top what they are for. */
export function SearchedText({ text }: { text: string }) {
  useEffect(() => {
    tell(text);
    return () => tell('');
  }, [text]);
  return null;
}

/** The address has it only sealed, which the browser cannot read. */
export function useSearchedText(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => searched,
    () => ''
  );
}
