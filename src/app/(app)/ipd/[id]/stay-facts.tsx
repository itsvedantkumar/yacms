import type { ReactNode } from 'react';

/** What is known about a stay, in small columns. Empty ones are left out. */
export function StayFacts({ facts }: { facts: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 tabular-nums md:grid-cols-3">
      {facts.map(
        ({ label, value }) =>
          value && (
            <div key={label} className="min-w-0">
              <dt className="text-small text-quiet">{label}</dt>
              <dd className="wrap-anywhere">{value}</dd>
            </div>
          )
      )}
    </dl>
  );
}
