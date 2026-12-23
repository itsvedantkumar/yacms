import type { ReactNode } from 'react';
import { LinkButton } from './button';

type Props = { title: string; hasHomeLink?: boolean; children: ReactNode };

/** A page that only says something, such as "Not allowed". */
export function MessagePage({ title, hasHomeLink = false, children }: Props) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1>{title}</h1>
      <p className="mt-3 mb-6 text-quiet">{children}</p>
      {hasHomeLink && (
        <LinkButton href="/" variant="primary">
          Home
        </LinkButton>
      )}
    </div>
  );
}
