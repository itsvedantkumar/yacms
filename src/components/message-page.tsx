import type { ReactNode } from 'react';
import { LinkButton } from './button';
import { Page } from './page';

type Props = { title: string; children: ReactNode };

/** A signed-in screen that only says something, such as "Not allowed". */
export function MessagePage({ title, children }: Props) {
  return (
    <Page title={title}>
      <Message>{children}</Message>
    </Page>
  );
}

/** The words, and the way on: Home, unless another button is given. */
export function Message({
  action = (
    <LinkButton href="/" variant="primary">
      Home
    </LinkButton>
  ),
  children,
}: {
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="max-w-form space-y-5">
      <p className="text-quiet">{children}</p>
      {action}
    </div>
  );
}
