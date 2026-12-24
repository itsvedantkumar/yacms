import type { ReactNode } from 'react';
import { Panel } from './panel';

type Props = {
  /** The `DemoBanner`, where the page is about the clinic. */
  banner?: ReactNode;
  /** Above the card: `ClinicName`, or `Brand` in a client component. */
  brand: ReactNode;
  /** Starts with the `h1`. */
  children: ReactNode;
};

/** A page outside the menu, such as "Sign in": one card in the middle of the screen. */
export function CardPage({ banner, brand, children }: Props) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      {banner}
      <main className="m-auto w-full px-gutter py-8">
        <div className="mx-auto max-w-auth">
          {brand}
          <Panel className="md:p-6">{children}</Panel>
        </div>
      </main>
    </div>
  );
}
