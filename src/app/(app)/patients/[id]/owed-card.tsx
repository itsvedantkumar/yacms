import Link from 'next/link';
import type { ReactNode } from 'react';
import { type Actor, can } from '@/auth/permissions';
import { linkClass } from '@/components/button';
import { formatDay } from '@/components/format';
import { CollectButton, type ToCollect } from '@/components/payments/collect-dialog';
import { StatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { BillRow } from '@/services/bills';
import type { Service } from '@/services/catalog';
import type { VisitRow } from '@/services/patient-history';

/** Visits of today whose fee is still to come. A doctor who is away sees nobody. */
export const unpaidToday = (visits: VisitRow[], today: string) =>
  visits.filter(
    ({ date, status, billId, feePaise, isAway }) =>
      date === today && status === 'booked' && billId === null && feePaise > 0 && !isAway
  );

type Item = {
  key: string;
  /** The token, or the number of the bill as a link to it. */
  title: ReactNode;
  /** Whose token, or the day of the bill. */
  about: string;
  paise: number;
  /** `null` where this person may not take it. */
  what: ToCollect | null;
};

type Props = {
  actor: Actor;
  name: string;
  /** All that this person may read, also those that owe nothing. */
  bills: BillRow[];
  /** From `unpaidToday`. */
  visits: VisitRow[];
  /** What can be added to the fee of a visit; `null` for who may not write its bill. */
  services: Service[] | null;
  isAdmitted: boolean;
};

/** What the patient can be asked for now, each with its button, and what is to go back. */
export function OwedCard({ actor, name, bills, visits, services, isAdmitted }: Props) {
  const items: Item[] = [
    ...visits.map((visit) => ({
      key: `visit ${visit.id}`,
      title: `Token ${visit.tokenNo} today`,
      about: visit.doctorName,
      paise: visit.feePaise,
      what: services && { visit, services },
    })),
    ...bills
      .filter(({ balancePaise }) => balancePaise > 0)
      .map((bill) => ({
        ...billItem(bill),
        what: can(actor, `payment.take.${bill.type}`)
          ? { billId: bill.id, duePaise: bill.balancePaise }
          : null,
      })),
  ];
  const refunds = bills.filter(({ balancePaise }) => balancePaise < 0).map(billItem);
  const [only] = items.length === 1 ? items : [];
  return (
    <section data-card data-first aria-label="Money" className="card">
      <div className="space-y-4 p-gutter">
        {items.length > 0 ? (
          <Sum label="Not collected" items={items} />
        ) : refunds.length > 0 ? (
          <Sum label="Refund due" items={refunds} />
        ) : (
          <div>
            <StatusBadge tone="good">All paid</StatusBadge>
            <p className="mt-1 text-amount font-semibold tabular-nums">{formatINR(0)}</p>
            {!isAdmitted && <p className="text-quiet">Nothing to collect.</p>}
          </div>
        )}
        {only?.what && <CollectButton name={name} what={only.what} className="w-full" />}
        {items.length > 1 && (
          <ul>
            {items.map(({ key, title, about, paise, what }) => (
              <li
                key={key}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2.5 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{title}</p>
                  <p className="text-small text-quiet tabular-nums">{about}</p>
                </div>
                <span className="font-medium whitespace-nowrap text-warn tabular-nums">
                  {formatINR(paise)}
                </span>
                {what && (
                  <CollectButton name={name} what={what} size="little" variant="soft" />
                )}
              </li>
            ))}
          </ul>
        )}
        {items.length > 0 && refunds.length > 0 && (
          <div className="border-t border-line pt-4">
            <p className="mb-1 font-medium">Refund due</p>
            <Lines items={refunds} />
          </div>
        )}
        {(actor.role === 'pharmacy' || actor.role === 'lab') && (
          <p className="text-small text-quiet">On {actor.role} bills only.</p>
        )}
        {isAdmitted && (
          <p className="text-small text-quiet">
            The current stay is billed at discharge and is not in this amount.
          </p>
        )}
      </div>
    </section>
  );
}

const billItem = ({ id, billNo, createdAt, balancePaise }: BillRow) => ({
  key: `bill ${id}`,
  title: (
    <Link href={`/bills/${id}`} className={`${linkClass} whitespace-nowrap`}>
      {billNo}
    </Link>
  ),
  about: formatDay(istDate(createdAt)),
  paise: Math.abs(balancePaise),
});

type Line = Omit<Item, 'what'>;

/** The status, all of it as one amount and, if it is one thing, what it is for. */
function Sum({ label, items }: { label: string; items: Line[] }) {
  return (
    <div>
      <StatusBadge tone="warn">{label}</StatusBadge>
      <p className="mt-1 text-amount font-semibold tabular-nums">
        {formatINR(items.reduce((sum, { paise }) => sum + paise, 0))}
      </p>
      {items.length === 1 ? (
        <p className="text-quiet tabular-nums">
          {items[0]!.title}, {items[0]!.about}
        </p>
      ) : (
        label === 'Refund due' && <Lines items={items} />
      )}
    </div>
  );
}

function Lines({ items }: { items: Line[] }) {
  return (
    <ul className="space-y-1">
      {items.map(({ key, title, about, paise }) => (
        <li key={key} className="flex justify-between gap-3 text-quiet tabular-nums">
          <span>
            {title}, {about}
          </span>
          <span className="font-medium whitespace-nowrap text-warn">
            {formatINR(paise)}
          </span>
        </li>
      ))}
    </ul>
  );
}
