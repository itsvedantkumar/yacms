import type { ReactNode } from 'react';

/**
 * What is known about a stay, in small columns; in a side column the labels stand beside
 * their values, so that no date is broken. Empty ones are left out.
 */
export function StayFacts({ facts }: { facts: { label: string; value: ReactNode }[] }) {
  return (
    <div className="@container">
      <dl className="grid grid-cols-auto-wide gap-x-4 gap-y-3 tabular-nums @xs:grid-cols-2 @xl:grid-cols-3">
        {facts.map(
          ({ label, value }) =>
            value && (
              <div key={label} className="contents min-w-0 @xs:block">
                <dt className="text-small text-quiet">{label}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            )
        )}
      </dl>
    </div>
  );
}
