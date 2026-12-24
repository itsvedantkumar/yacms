import type { ReactNode } from 'react';
import { LinkButton } from './button';
import { PrintButton } from './print-button';

type Props = {
  /** Where "Back" goes: the record this paper belongs to. */
  back: string;
  /** A `PaperSheet`, such as `BillDocument`. */
  children: ReactNode;
};

/** A print page: buttons that stay off the paper, and the paper. */
export function PrintPage({ back, children }: Props) {
  return (
    <>
      <div className="mx-auto mb-4 grid max-w-paper grid-cols-2 gap-2 print:hidden">
        <PrintButton variant="primary" />
        <LinkButton href={back} icon="back">
          Back
        </LinkButton>
      </div>
      {children}
    </>
  );
}
