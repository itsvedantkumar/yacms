'use client';

import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from 'react';
import { Field } from './field';
import { Icon } from './icon';
import { inputClass } from './input-class';

type Props<Item> = {
  label: string;
  placeholder?: string;
  /** A route made with `searchRoute`, such as `/api/patients/search`. */
  url: string;
  itemKey: (item: Item) => number;
  /** One result: a `<div>` with a main and a quiet line. */
  renderItem: (item: Item) => ReactNode;
  onPick: (item: Item) => void;
  /** Told of every change, for example to fill in a new record with it. */
  onType?: (text: string) => void;
  /** Said beside the label when nothing matches: "No patient found." Keep it short. */
  emptyText: string;
  /** A button for what is not on file yet: beside the box, on a phone below it. */
  action?: ReactNode;
  error?: string;
  autoFocus?: boolean;
};

type Found<Item> = { text: string; items: Item[] | 'failed' };

const MIN_LENGTH = 2;
const PAUSE_MS = 200;
const FAILED = 'Search failed. Check the internet.';

/**
 * Finds a record while typing. Arrow keys move, Enter picks, Escape closes the list.
 * Enter may come before the answer: a single result is then picked when it arrives.
 */
export function SearchBox<Item>({
  label,
  placeholder,
  url,
  itemKey,
  renderItem,
  onPick,
  onType,
  emptyText,
  action,
  error,
  autoFocus,
}: Props<Item>) {
  const listId = useId();
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState<Found<Item> | null>(null);
  const [marked, setMarked] = useState(-1);
  const [isOpen, setIsOpen] = useState(false);
  /** The text for which Enter came before the results. */
  const enteredText = useRef<string>(null);

  const text = typed.trim();
  const pickIfEntered = useEffectEvent((items: Item[]) => {
    if (enteredText.current === text && items.length === 1) onPick(items[0]!);
  });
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
        setFound({ text, items: response.ok ? items : 'failed' });
        // Enter takes a single result at once; with several, the user must choose.
        setMarked(items.length === 1 ? 0 : -1);
        if (response.ok) pickIfEntered(items);
      } catch {
        if (!request.signal.aborted) setFound({ text, items: 'failed' });
      }
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [text, url]);

  // Results of an earlier text are never offered: Enter could pick the wrong one.
  const current = found?.text === text ? found.items : null;
  const items = Array.isArray(current) ? current : [];
  const isListOpen = isOpen && items.length > 0;

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      // Never sends the form around the box.
      event.preventDefault();
      if (isListOpen && items[marked]) onPick(items[marked]);
      else if (!current) enteredText.current = text;
    } else if (event.key === 'Escape' && isListOpen) {
      event.preventDefault();
      setIsOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (items.length === 0) return;
      setIsOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next =
        marked < 0 && step < 0
          ? items.length - 1
          : (marked + step + items.length) % items.length;
      setMarked(next);
      document
        .getElementById(optionId(listId, next))
        ?.scrollIntoView({ block: 'nearest' });
    }
  }

  const status = current === 'failed' ? FAILED : current?.length === 0 ? emptyText : '';
  return (
    <div className={action ? 'grid items-start gap-3 sm:grid-cols-wide-auto' : ''}>
      <div
        className="relative min-w-0"
        onBlur={() => {
          setIsOpen(false);
          enteredText.current = null;
        }}
      >
        <Field {...{ label, status, error, autoFocus }}>
          {(props) => (
            <span className="relative block">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-quiet">
                <Icon name="search" />
              </span>
              <input
                {...props}
                type="text"
                role="combobox"
                aria-expanded={isListOpen}
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={
                  isListOpen && marked >= 0 ? optionId(listId, marked) : undefined
                }
                autoComplete="off"
                spellCheck={false}
                maxLength={60}
                placeholder={placeholder}
                className={`${inputClass} pl-10`}
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                  setIsOpen(true);
                  setMarked(-1);
                  onType?.(event.target.value);
                }}
                onFocus={() => setIsOpen(true)}
                onKeyDown={onKeyDown}
              />
            </span>
          )}
        </Field>
        <div hidden={!isListOpen} className="absolute inset-x-0 top-full z-20 mt-1">
          <SearchResults
            {...{ label, items, marked, itemKey, renderItem, onPick }}
            id={listId}
          />
        </div>
      </div>
      {/* Level with the box, below its label. */}
      {action && <div className="grid sm:mt-6">{action}</div>}
    </div>
  );
}

const optionId = (listId: string, index: number) => `${listId}-${index}`;

type ResultsProps<Item> = Pick<
  Props<Item>,
  'label' | 'itemKey' | 'renderItem' | 'onPick'
> & {
  id: string;
  items: Item[];
  /** The one that Enter picks; -1 is none. */
  marked: number;
};

/** The open list. */
export function SearchResults<Item>({
  id,
  label,
  items,
  marked,
  itemKey,
  renderItem,
  onPick,
}: ResultsProps<Item>) {
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={label}
      className="max-h-80 overflow-y-auto rounded-md border border-line-strong bg-surface py-1 shadow-pop"
    >
      {items.map((item, i) => (
        <li
          key={itemKey(item)}
          id={optionId(id, i)}
          role="option"
          aria-selected={i === marked}
          className="cursor-pointer px-3 py-2 hover:bg-tint aria-selected:bg-tint"
          // Keeps the focus in the box, so that the list is still there for the click.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(item)}
        >
          {renderItem(item)}
        </li>
      ))}
    </ul>
  );
}
