'use client';

import { type ComponentProps, type ReactNode, useId, useRef } from 'react';
import { Icon } from './icon';
import { inputClass, textAreaClass } from './input-class';
import { useEarlyInput } from './use-early-input';

type FieldProps = {
  label: string;
  error?: string;
  hint?: ReactNode;
  /** Adds "(optional)" to the label. */
  optional?: boolean;
};
type ControlProps = {
  id: string;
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
  optional,
  children,
}: FieldProps & { children: (props: ControlProps) => ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEarlyInput(ref);
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean);
  return (
    <div ref={ref} className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-small font-medium">
        {label}
        {optional && <span className="font-normal text-quiet"> (optional)</span>}
      </label>
      {children({
        id,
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

export function TextField({
  label,
  error,
  hint,
  optional,
  className = '',
  ...input
}: FieldProps & Omit<ComponentProps<'input'>, 'id'>) {
  return (
    <Field {...{ label, error, hint, optional }}>
      {(props) => (
        <input
          autoComplete="off"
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
  optional,
  ...input
}: FieldProps & Omit<ComponentProps<'textarea'>, 'id'>) {
  return (
    <Field {...{ label, error, hint, optional }}>
      {(props) => <textarea rows={3} className={textAreaClass} {...input} {...props} />}
    </Field>
  );
}

/** Children are the `<option>`s. */
export function SelectField({
  label,
  error,
  hint,
  optional,
  ...select
}: FieldProps & Omit<ComponentProps<'select'>, 'id'>) {
  return (
    <Field {...{ label, error, hint, optional }}>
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
