'use client';

import { Button } from './button';

export function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-md px-4 py-16 text-center">
      <h1>Something went wrong</h1>
      <p className="mt-3 mb-6 text-quiet">Nothing was saved. Please try again.</p>
      <Button variant="primary" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
