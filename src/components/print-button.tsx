'use client';

import type { ComponentProps } from 'react';
import { Button } from './button';

export function PrintButton(props: Pick<ComponentProps<typeof Button>, 'variant'>) {
  return (
    <Button
      {...props}
      icon="print"
      className="print:hidden"
      onClick={() => window.print()}
    >
      Print
    </Button>
  );
}
