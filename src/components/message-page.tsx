import type { ReactNode } from 'react';
import { LinkButton } from './button';
import { EmptyState } from './empty-state';
import { Page } from './page';

const HOME = (
  <LinkButton href="/" variant="primary">
    Home
  </LinkButton>
);

type MessageProps = {
  /** The way on: Home, unless another button is given. */
  action?: ReactNode;
  /** What to do next, in one sentence. */
  children: ReactNode;
};
type Props = MessageProps & {
  title: string;
  /** What happened: "Bill not found". */
  message: string;
};

/** A signed-in screen that only says something, such as "Not allowed". */
export function MessagePage({ title, message, action = HOME, children }: Props) {
  return (
    <Page title={title}>
      <EmptyState title={message} action={action}>
        {children}
      </EmptyState>
    </Page>
  );
}

/** The same on a `CardPage`, whose card is the frame around it. */
export function Message({ action = HOME, children }: MessageProps) {
  return (
    <div className="space-y-5">
      <p className="text-quiet">{children}</p>
      {action}
    </div>
  );
}
