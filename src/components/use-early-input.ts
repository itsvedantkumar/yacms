'use client';

import { type RefObject, useEffect, useSyncExternalStore } from 'react';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const neverChanges = () => () => {};

/** False only while a page from the server waits for its scripts. */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    neverChanges,
    () => true,
    () => false
  );
}

/**
 * On a slow connection people type before the scripts of the page have loaded. The box
 * shows that text, but React never heard of it and would wipe it at the next change.
 * This hook types it again, once, for every control inside `ref`.
 */
export function useEarlyInput(ref: RefObject<HTMLElement | null>): void {
  const isHydrated = useIsHydrated();
  useEffect(() => {
    if (isHydrated) return;
    const controls = ref.current!.querySelectorAll<Control>('input, select, textarea');
    const early = [...controls]
      .filter(wasChanged)
      .map((control) => ({ control, value: control.value }));
    // Not here, because every field must first have noted its text: the first change draws
    // the whole form again. A timer would leave a moment in which the boxes are empty.
    if (early.length > 0) queueMicrotask(() => early.forEach(enterAgain));
  }, [isHydrated, ref]);
}

const isTick = (control: Control): control is HTMLInputElement =>
  control.type === 'radio' || control.type === 'checkbox';

function wasChanged(control: Control): boolean {
  if (control instanceof HTMLSelectElement) {
    const options = [...control.options];
    const first = options.find((option) => option.defaultSelected) ?? options[0];
    return control.value !== first?.value;
  }
  if (isTick(control)) {
    // The radio button that went off did so by itself.
    const wentOff = control.type === 'radio' && !control.checked;
    return control.checked !== control.defaultChecked && !wentOff;
  }
  return control.value !== control.defaultValue;
}

function enterAgain({ control, value }: { control: Control; value: string }): void {
  if (isTick(control)) {
    control.checked = control.defaultChecked;
    control.click();
  } else if (control instanceof HTMLSelectElement) {
    control.value = value;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    // React hears of a change only when the text differs from what it saw last, and it
    // sees what is set on the element itself, not what goes through the prototype.
    control.value = control.defaultValue;
    const prototype = Object.getPrototypeOf(control) as Control;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(control, value);
    control.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
