'use client';

import { type ComponentProps, useState } from 'react';
import { Field } from './field';
import { inputClass } from './input-class';

type Props = Omit<ComponentProps<'input'>, 'id' | 'type'> & {
  label: string;
  error?: string;
  hint?: string;
};

/** With a button to show what was typed. */
export function PasswordField({ label, error, hint, autoFocus, ...input }: Props) {
  const [isShown, setIsShown] = useState(false);
  return (
    <Field {...{ label, error, hint, autoFocus }}>
      {(props) => (
        <div className="relative">
          <input
            maxLength={128}
            autoCapitalize="none"
            spellCheck={false}
            className={`${inputClass} pr-16`}
            {...input}
            {...props}
            type={isShown ? 'text' : 'password'}
          />
          <button
            type="button"
            onClick={() => setIsShown(!isShown)}
            aria-label={`${isShown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            className="absolute top-0 right-0 h-control rounded-md px-3 text-control font-medium text-accent"
          >
            {isShown ? 'Hide' : 'Show'}
          </button>
        </div>
      )}
    </Field>
  );
}
