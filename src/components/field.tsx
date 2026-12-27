'use client';

import { type ComponentProps, type ReactNode, useId, useRef } from 'react';
import { Icon } from './icon';
import { inputClass, textAreaClass } from './input-class';
import { useAutoFocus, useEarlyInput } from './use-early-input';

type FieldProps = {
  label: string;
  error?: string;
  hint?: ReactNode;
  /**
   * What just happened, in a few words: "No patient found." It stands beside the label,
   * where nothing has to move for it. Give '' while there is nothing to say.
   */
  status?: ReactNode;
  /** Adds "(optional)" to the label. */
  optional?: boolean;
  /** Starts here. Give it to the field and never to the control itself (`useAutoFocus`). */
  autoFocus?: boolean;
};
type ControlProps = {
  id: string;
  autoFocus: boolean;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
};

/**
 * Label, hint and error around any control. The ready-made fields below cover most
 * needs; for another control: `<Field label="…">{(props) => <input {...props} />}</Field>`.
 */
export function Field({
  label,
  error,
  hint,
  status,
  optional,
  autoFocus,
  children,
}: FieldProps & { children: (props: ControlProps) => ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEarlyInput(ref);
  const startsHere = useAutoFocus(ref, autoFocus);
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean);
  return (
    <div ref={ref} className="min-w-0">
      <div className="mb-1.5 flex items-baseline gap-x-2 text-small">
        <label htmlFor={id} className="min-w-0 font-medium">
          {label}
          {optional && <span className="font-normal text-quiet"> (optional)</span>}
        </label>
        {status !== undefined && (
          <p role="status" className="min-w-0 flex-1 text-quiet tabular-nums">
            {status}
          </p>
        )}
      </div>
      {children({
        id,
        autoFocus: startsHere,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy.join(' ') || undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-small text-quiet">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-small text-danger">
      {children}
    </p>
  );
}

/**
 * Short boxes, two in a row and each half as wide as the form. On a phone they stand one
 * below the other, except numbers and the like: `onPhone` keeps those side by side.
 */
export function FieldGrid({
  onPhone = false,
  children,
}: {
  onPhone?: boolean;
  children: ReactNode;
}) {
  const columns = onPhone ? 'grid-cols-2' : 'sm:grid-cols-2';
  return <div className={`grid items-start gap-x-3 gap-y-5 ${columns}`}>{children}</div>;
}

export function TextField({
  label,
  error,
  hint,
  status,
  optional,
  autoFocus,
  className = '',
  ...input
}: FieldProps & Omit<ComponentProps<'input'>, 'id'>) {
  return (
    <Field {...{ label, error, hint, status, optional, autoFocus }}>
      {(props) => (
        <input
          autoComplete="off"
          // Says so by itself: Safari shows the date of today instead (globals.css).
          data-empty={(input.type === 'date' && input.value === '') || undefined}
          className={`${inputClass} ${className}`}
          {...input}
          {...props}
        />
      )}
    </Field>
  );
}

export function TextAreaField({
  label,
  error,
  hint,
  status,
  optional,
  autoFocus,
  ...input
}: FieldProps & Omit<ComponentProps<'textarea'>, 'id'>) {
  return (
    <Field {...{ label, error, hint, status, optional, autoFocus }}>
      {(props) => <textarea rows={3} className={textAreaClass} {...input} {...props} />}
    </Field>
  );
}

/** Children are the `<option>`s. */
export function SelectField({
  label,
  error,
  hint,
  status,
  optional,
  autoFocus,
  ...select
}: FieldProps & Omit<ComponentProps<'select'>, 'id'>) {
  return (
    <Field {...{ label, error, hint, status, optional, autoFocus }}>
      {(props) => <Select {...select} {...props} />}
    </Field>
  );
}

export function Select(props: ComponentProps<'select'>) {
  return (
    <span className="relative block">
      <select className={`${inputClass} appearance-none truncate pr-9`} {...props} />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex rotate-90 items-center text-quiet">
        <Icon name="chevron" size={16} />
      </span>
    </span>
  );
}
