'use client';

import { useEffect, useEffectEvent, useState } from 'react';

type Answer<Item> = Item[] | 'failed';

const MIN_LENGTH = 2;
const PAUSE_MS = 200;

/**
 * What a route made with `searchRoute` finds for a text while it is typed: `null` until the
 * answer is there, which `onAnswer` hears of too. Results of an earlier text are never given: Enter could pick the wrong one.
 */
export function useFound<Item>(
  url: string,
  text: string,
  onAnswer: (items: Item[]) => void
): Answer<Item> | null {
  const [found, setFound] = useState<{ text: string; answer: Answer<Item> } | null>(null);
  const tell = useEffectEvent(onAnswer);
  useEffect(() => {
    if (text.length < MIN_LENGTH) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: text }),
          signal: request.signal,
        });
        const items: Item[] = await response.json();
        setFound({ text, answer: response.ok ? items : 'failed' });
        if (response.ok) tell(items);
      } catch {
        if (!request.signal.aborted) setFound({ text, answer: 'failed' });
      }
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [text, url]);
  return found !== null && found.text === text ? found.answer : null;
}
