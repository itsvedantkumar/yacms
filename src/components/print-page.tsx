import type { ComponentProps, ReactNode } from 'react';
import { Page } from './page';
import { PrintButton } from './print-button';

type Props = Pick<ComponentProps<typeof Page>, 'title' | 'back' | 'filters' | 'menu'> & {
  /** A `PaperSheet`, such as `BillDocument`. */
  children: ReactNode;
};

/** A print page: the paper, and around it what stays off the paper. */
export function PrintPage({ children, ...page }: Props) {
  return (
    <Page {...page} actions={<PrintButton variant="primary" />} flush>
      <div className="flex-1 bg-page px-gutter py-5 print:bg-surface print:p-0">
        {children}
      </div>
    </Page>
  );
}
