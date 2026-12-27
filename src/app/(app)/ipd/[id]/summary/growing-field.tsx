'use client';

import type { ComponentProps } from 'react';
import { TextAreaField } from '@/components/field';
import { textAreaClass } from '@/components/input-class';

/**
 * A box as high as its text. Whoever signs must see all of it, and not the beginning of a
 * dose. An older browser keeps the height of `rows` and scrolls.
 */
export function GrowingField(props: ComponentProps<typeof TextAreaField>) {
  return (
    <TextAreaField
      rows={1}
      {...props}
      className={`${textAreaClass} field-sizing-content ${props.className ?? 'min-h-control resize-none'}`}
    />
  );
}
