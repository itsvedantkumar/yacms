'use client';

import Link from 'next/link';
import { Fragment } from 'react';
import { PersonCell } from '@/components/avatar';
import { ageAndSex } from '@/components/format';
import { CollectButton } from '@/components/payments/collect-dialog';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { formatINR } from '@/domain/money';
import type { Visit } from '@/services/appointments';
import type { Service } from '@/services/catalog';
import { opdHref } from './opd-href';
import type { TokenGroup } from './token-groups';
import { FeeBadge, PhoneNumber, VISIT_TYPE_LABELS } from './visit-facts';
import { owedForVisit } from './visit-money';

/** What this person may collect here. */
export type CollectRights = {
  /** What can be added to the fee of a visit; `null` for who may not write its bill. */
  services: Service[] | null;
  /** Has `payment.take.opd`. */
  mayTake: boolean;
};

type Props = CollectRights & {
  /** For screen readers. */
  caption: string;
  groups: TokenGroup[];
  /** Off where the page names the only group already. */
  hasHeads?: boolean;
  /** What a row opens: the patient, or the visit beside the list of its day. */
  opens: 'patient' | 'visit';
  /** The visit that is open beside the list. */
  currentId?: number;
  onCollected?: (visitId: number) => void;
};

const CELL = 'wide:h-row wide:border-t wide:border-line wide:px-2.5 phone:block';
const HEAD = 'h-9.5 px-2.5 text-small font-medium text-quiet';

/**
 * The tokens of a day by sitting, each with its fee and what is still to be collected. On
 * a phone a token is one line. Goes into a `Panel isFlush`.
 */
export function TokenTable({ caption, groups, hasHeads = true, ...row }: Props) {
  return (
    <div className="@container">
      <table role="table" className="w-full border-collapse wide:table-fixed phone:block">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup" className="phone:sr-only">
          <tr role="row" className="border-t border-line">
            <th
              role="columnheader"
              scope="col"
              className={`w-18 pl-gutter text-left ${HEAD}`}
            >
              Token
            </th>
            <th role="columnheader" scope="col" className={`text-left ${HEAD}`}>
              Patient
            </th>
            <th
              role="columnheader"
              scope="col"
              className={`hidden w-29 text-left @2xl:table-cell ${HEAD}`}
            >
              Visit
            </th>
            <th role="columnheader" scope="col" className={`w-24 text-right ${HEAD}`}>
              Fee
            </th>
            <th role="columnheader" scope="col" className={`w-39 pr-gutter ${HEAD}`}>
              <span className="sr-only">Payment</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="phone:block">
          {groups.map(({ key, title, isAway, visits }) => (
            <Fragment key={key}>
              {hasHeads && visits.length > 0 && (
                <tr role="row" className="phone:block">
                  <th
                    role="rowheader"
                    scope="rowgroup"
                    colSpan={5}
                    className="sticky top-header z-2 h-9 border-t border-line bg-page px-gutter text-left text-small font-semibold text-text phone:block phone:py-2"
                  >
                    {title}
                    {isAway && (
                      <span className="font-medium text-warn">, away today</span>
                    )}
                  </th>
                </tr>
              )}
              {visits.map((visit) => (
                <TokenRow key={visit.id} visit={visit} isAway={isAway} {...row} />
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TokenRow({
  visit,
  isAway,
  opens,
  currentId,
  services,
  mayTake,
  onCollected,
}: Omit<Props, 'caption' | 'groups' | 'hasHeads'> & { visit: Visit; isAway: boolean }) {
  const { id, date, tokenNo, patient, doctor, visitType, status, bill, feePaise } = visit;
  const isCancelled = status === 'cancelled';
  const isCurrent = id === currentId;
  const mustCall = isAway && !isCancelled;
  const owedPaise = owedForVisit(visit);
  const href =
    opens === 'patient'
      ? `/patients/${patient.id}`
      : opdHref({ date, doctor: doctor.id, visit: id });
  const about = opens === 'patient' ? [] : [patient.uhid];
  // For a doctor who is away the patient is called and moved first.
  const canCollect = owedPaise > 0 && !isAway && (bill ? mayTake : services !== null);
  return (
    <tr
      role="row"
      aria-current={isCurrent ? 'true' : undefined}
      className={`linked-row phone:grid phone:grid-cols-token phone:items-center phone:gap-2.5 phone:border-t phone:border-line phone:px-gutter phone:py-2.5 ${isCurrent ? 'bg-tint' : 'hover:bg-hover'} ${isCancelled ? 'text-quiet' : ''}`}
    >
      <td role="cell" className={`${CELL} wide:pl-gutter`}>
        <span
          className={`grid size-8 place-items-center rounded-sm font-semibold tabular-nums ${isCurrent ? 'bg-surface' : 'bg-ground'} ${isCancelled ? 'line-through' : 'text-text'}`}
        >
          {tokenNo}
        </span>
      </td>
      <td role="cell" className={`${CELL} min-w-0 wide:py-1.5`}>
        <PersonCell
          id={patient.id}
          name={patient.name}
          below={
            <>
              {[...about, ageAndSex(patient)].join(', ')}
              <span className="@2xl:hidden phone:hidden">
                , {VISIT_TYPE_LABELS[visitType]}
              </span>
              {mustCall && (
                <span className="block">
                  <PhoneNumber phone={patient.phone} mustCall />
                </span>
              )}
              {isCancelled && <span className="block">{visit.cancelReason}</span>}
            </>
          }
        >
          <Link
            href={href}
            // The list stays where it is while the pane beside it changes.
            scroll={opens === 'patient'}
            className={`row-link ${isCancelled ? 'line-through' : ''}`}
          >
            {patient.name}
          </Link>
        </PersonCell>
      </td>
      <td role="cell" className={`${CELL} hidden @2xl:table-cell phone:hidden`}>
        <span className={`whitespace-nowrap ${isCancelled ? 'line-through' : ''}`}>
          {VISIT_TYPE_LABELS[visitType]}
        </span>
      </td>
      <td role="cell" className={`${CELL} text-right font-medium tabular-nums`}>
        {owedPaise > 0 ? (
          <StatusBadge tone="warn">{formatINR(owedPaise)}</StatusBadge>
        ) : (
          <span className={isCancelled ? 'line-through' : ''}>
            {formatINR(bill ? bill.totalPaise : feePaise)}
          </span>
        )}
      </td>
      <td role="cell" className={`${CELL} text-right wide:pr-gutter`}>
        {canCollect ? (
          <CollectButton
            name={patient.name}
            size="little"
            variant="soft"
            focusAfter="row"
            what={
              bill
                ? { billId: bill.id, duePaise: owedPaise }
                : {
                    visit: { id, visitType, feePaise, doctorId: doctor.id },
                    services: services!,
                  }
            }
            onCollected={() => onCollected?.(id)}
          />
        ) : isCancelled ? (
          <StatusBadge tone="quiet">Cancelled</StatusBadge>
        ) : bill ? (
          <BillStatusBadge bill={bill} />
        ) : (
          <FeeBadge feePaise={feePaise} />
        )}
      </td>
    </tr>
  );
}
