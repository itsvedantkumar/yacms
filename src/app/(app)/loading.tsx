import { Page } from '@/components/page';

export default function Loading() {
  return (
    <Page title="Loading…">
      <p role="status" className="text-quiet">
        One moment.
      </p>
    </Page>
  );
}
