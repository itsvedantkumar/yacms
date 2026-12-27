import type { KeyboardEvent } from 'react';

/**
 * For the `onKeyDown` of a form that is typed from a list or a pack: Enter goes to the next
 * box, and after the last one to the button that saves.
 */
export function focusNextOnEnter(event: KeyboardEvent<HTMLFormElement>) {
  const { target, currentTarget } = event;
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  // A search has used the key already; a button is pressed by it.
  if (event.defaultPrevented) return;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement))
    return;
  event.preventDefault();
  const stops = [
    ...currentTarget.querySelectorAll<HTMLElement>(
      'input, select, button[type="submit"]'
    ),
  ];
  const next = stops[stops.indexOf(target) + 1];
  next?.focus();
  if (next instanceof HTMLInputElement) next.select();
}
