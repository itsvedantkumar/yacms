import { Page } from '@/components/page';

export default function Loading() {
  return (
    <Page title="Loading…">
      <p role="status" className="sr-only">
        One moment.
      </p>
      <div aria-hidden="true" className="card">
        <div className="card-head">
          <Words className="w-36" />
        </div>
        {ROWS.map((width) => (
          <div
            key={width}
            className="flex h-row items-center justify-between border-t border-line px-gutter"
          >
            <Words className={width} />
            <Words className="w-14" />
          </div>
        ))}
      </div>
    </Page>
  );
}

/** Of different lengths, as names are. */
const ROWS = ['w-48', 'w-36', 'w-56', 'w-40', 'w-44', 'w-32'];

/** Where words will stand. */
function Words({ className }: { className: string }) {
  return <span className={`h-2.5 rounded-full bg-line-soft ${className}`} />;
}
