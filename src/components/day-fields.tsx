'use client';

import {
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button } from './button';
import { TextField } from './field';

type Field = { name: string; label: string; value: string };
type Props = { fields: Field[]; children?: ReactNode };

/**
 * The boxes of a `DateFilter`, the "Show" button and what stands after it. On a phone the
 * button is there only while the boxes differ from the days on screen.
 */
export function DayFields({ fields, children }: Props) {
  const onScreen = fields.map(({ value }) => value).join();
  const [isChanged, setIsChanged] = useState(false);
  const [lastOnScreen, setLastOnScreen] = useState(onScreen);
  if (onScreen !== lastOnScreen) {
    setLastOnScreen(onScreen);
    setIsChanged(false);
  }
  return (
    <>
      {fields.map((field) => (
        <DayField
          key={field.name}
          {...field}
          onDays={(days) => setIsChanged(days.join() !== onScreen)}
        />
      ))}
      <Button
        type="submit"
        className={`max-md:odd:col-span-2 ${isChanged ? '' : 'max-md:hidden'}`}
      >
        Show
      </Button>
      {children}
    </>
  );
}

/**
 * Choosing a day in the calendar shows it at once. While a date is typed every key can
 * make a valid but wrong day, so that waits for Enter or "Show".
 */
function DayField({
  name,
  label,
  value,
  onDays,
}: Field & { onDays: (days: string[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const isTyping = useRef(false);

  // After a move to another day. A `key` would close the calendar and lose the focus.
  useEffect(() => {
    ref.current!.value = value;
  }, [value]);

  function onKeyDown({ key, altKey }: KeyboardEvent) {
    const opensCalendar = key === ' ' || key === 'F4' || altKey;
    isTyping.current = !opensCalendar;
  }
  function onChange({ target }: ChangeEvent<HTMLInputElement>) {
    const days = [
      ...target.form!.querySelectorAll<HTMLInputElement>('input[type=date]'),
    ].map((input) => input.value);
    onDays(days);
    if (isTyping.current) return;
    // With "From" after "To", the other one is chosen next.
    if (days[0]! <= days.at(-1)! && days.every(Boolean)) target.form!.requestSubmit();
  }
  return (
    <TextField
      ref={ref}
      type="date"
      name={name}
      label={label}
      defaultValue={value}
      required
      onPointerDown={() => {
        isTyping.current = false;
      }}
      onKeyDown={onKeyDown}
      onChange={onChange}
    />
  );
}
