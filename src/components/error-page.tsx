'use client';

import { Button } from './button';
import { Message } from './message-page';
import { Page } from './page';

type Props = { retry: () => void };

/** A signed-in screen that broke. The menu and the header still work. */
export function ErrorPage({ retry }: Props) {
  return (
    <Page title="Something went wrong">
      <ErrorMessage retry={retry} />
    </Page>
  );
}

export function ErrorMessage({ retry }: Props) {
  return (
    <div role="alert">
      <Message
        action={
          <Button variant="primary" onClick={() => retry()}>
            Try again
          </Button>
        }
      >
        Nothing was saved. Please try again.
      </Message>
    </div>
  );
}
