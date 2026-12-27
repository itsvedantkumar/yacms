import type { ComponentProps, ReactNode } from 'react';
import { Page } from './page';
import { PrintButton } from './print-button';

type Props = Pick<
  ComponentProps<typeof Page>,
  'title' | 'patientName' | 'back' | 'filters' | 'menu'
> & {
  /** A `PaperSheet`, such as `BillDocument`. */
  children: ReactNode;
  /** Buttons before "Print". */
  more?: ReactNode;
  /** Off where one of those is the main button: the paper is out of date. */
  isPrintNext?: boolean;
};

/**
 * First on a screen that is printed as it is, such as a report: on paper, whose it is. On
 * the screen the menu says it.
 */
export function PrintHead({
  name,
  details = [],
}: {
  name: string;
  /** Each a line of its own. Empty ones are left out. */
  details?: (string | null | false)[];
}) {
  return (
    <div className="hidden print:block">
      <p className="font-semibold">{name}</p>
      {details.map(
        (detail) =>
          detail && (
            <p key={detail} className="text-small whitespace-pre-line text-quiet">
              {detail}
            </p>
          )
      )}
    </div>
  );
}

/** A print page: the paper, and around it what stays off the paper. */
export function PrintPage({ children, more, isPrintNext = true, ...page }: Props) {
  const actions = (
    <>
      {more}
      <PrintButton variant={isPrintNext ? 'primary' : 'secondary'} />
    </>
  );
  return (
    <Page {...page} actions={actions} flush>
      <div className="flex-1 bg-page px-gutter py-5 print:bg-surface print:p-0">
        {children}
      </div>
    </Page>
  );
}
