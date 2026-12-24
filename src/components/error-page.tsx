'use client';

import { Button } from './button';
import { Message, MessagePage } from './message-page';

type Props = { retry: () => void };

/** A signed-in screen that broke. The menu and the header still work. */
export function ErrorPage({ retry }: Props) {
  return (
    <MessagePage
      title="Something went wrong"
      message="Nothing was saved"
      action={<RetryButton retry={retry} />}
    >
      <span role="alert">Please try again.</span>
    </MessagePage>
  );
}

/** The same on a `CardPage`. */
export function ErrorMessage({ retry }: Props) {
  return (
    <div role="alert">
      <Message action={<RetryButton retry={retry} />}>
        Nothing was saved. Please try again.
      </Message>
    </div>
  );
}

function RetryButton({ retry }: Props) {
  return (
    <Button variant="primary" onClick={() => retry()}>
      Try again
    </Button>
  );
}
