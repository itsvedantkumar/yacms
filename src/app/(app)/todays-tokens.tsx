'use client';

import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { EmptyState } from '@/components/empty-state';
import { Panel } from '@/components/panel';
import { SegmentChoice } from '@/components/segments';
import { useEarlyInput } from '@/components/use-early-input';
import type { TokenGroup } from './opd/token-groups';
import { type CollectRights, TokenTable } from './opd/token-table';
import { owedForVisit } from './opd/visit-money';

const ALL = 'all';

/**
 * Today's queue and its money in one list. The chosen doctor and the tick are kept in the
 * address, for the way back from a patient.
 */
export function TodaysTokens({
  doctors,
  groups,
  ...rights
}: CollectRights & {
  doctors: { id: number; name: string }[];
  groups: TokenGroup[];
}) {
  const params = useSearchParams();
  const address = params?.toString() ?? '';
  const inAddress = {
    address,
    asked: params?.get('doctor') ?? ALL,
    isUnpaidOnly: params?.get('unpaid') === '1',
  };
  // The address follows a click a moment later; a link to this screen changes it first.
  const [chosen, setChosen] = useState(inAddress);
  if (chosen.address !== address) setChosen(inAddress);
  const { asked, isUnpaidOnly } = chosen;
  const doctor = doctors.some(({ id }) => String(id) === asked) ? asked : ALL;
  // Just collected: they stay where they are, also while only unpaid fees are shown.
  const [keptIds, setKeptIds] = useState<number[]>([]);
  const tick = useRef<HTMLLabelElement>(null);
  useEarlyInput(tick);

  const ofDoctor = (chosen: string) =>
    groups.filter(({ doctorId }) => chosen === ALL || String(doctorId) === chosen);
  const countOf = (chosen: string) =>
    ofDoctor(chosen).reduce((sum, { visits }) => sum + visits.length, 0);
  const isUnpaid = (group: TokenGroup, visit: TokenGroup['visits'][number]) =>
    !group.isAway && owedForVisit(visit) > 0;
  const unpaid = ofDoctor(doctor)
    .map((group) => group.visits.filter((visit) => isUnpaid(group, visit)).length)
    .reduce((sum, count) => sum + count, 0);
  const rows = ofDoctor(doctor).map((group) => ({
    ...group,
    visits: isUnpaidOnly
      ? group.visits.filter(
          (visit) => isUnpaid(group, visit) || keptIds.includes(visit.id)
        )
      : group.visits,
  }));
  const isEmpty = rows.every(({ visits }) => visits.length === 0);

  function show(nextDoctor: string, onlyUnpaid: boolean) {
    setChosen({ address, asked: nextDoctor, isUnpaidOnly: onlyUnpaid });
    setKeptIds([]);
    const next = new URLSearchParams();
    if (nextDoctor !== ALL) next.set('doctor', nextDoctor);
    if (onlyUnpaid) next.set('unpaid', '1');
    // Without asking the server: everything is here already.
    window.history.replaceState(null, '', next.size > 0 ? `/?${next}` : '/');
  }
  return (
    <Panel
      isFlush
      title="Today’s tokens"
      actions={
        <label
          ref={tick}
          className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-line-strong px-3 font-medium has-checked:border-warn has-checked:bg-warn-tint has-checked:text-warn has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent max-lg:h-control"
        >
          <input
            type="checkbox"
            checked={isUnpaidOnly}
            onChange={(event) => show(doctor, event.target.checked)}
            className="size-4 accent-warn focus-visible:outline-none"
          />
          <span>
            Fee not collected <span className="tabular-nums">{unpaid}</span>
          </span>
        </label>
      }
    >
      {doctors.length > 1 && (
        <div className="px-gutter pb-3.5">
          <SegmentChoice
            legend="Doctor"
            value={doctor}
            onChange={(next) => show(next, isUnpaidOnly)}
            choices={[
              { value: ALL, label: 'All', longLabel: 'All doctors', count: countOf(ALL) },
              ...doctors.map(({ id, name }) => ({
                value: String(id),
                label: shortName(name),
                longLabel: name,
                count: countOf(String(id)),
              })),
            ]}
          />
        </div>
      )}
      {isEmpty ? (
        <div role="status" className="border-t border-line">
          <EmptyState
            title={
              countOf(doctor) === 0 ? 'No visits booked today' : 'All fees are collected'
            }
          />
        </div>
      ) : (
        <TokenTable
          caption="Today’s tokens"
          opens="patient"
          groups={rows}
          hasHeads={rows.length > 1}
          onCollected={(id) => setKeptIds([...keptIds, id])}
          {...rights}
        />
      )}
    </Panel>
  );
}

/** `Dr Anjali Deshmukh` as `Dr Deshmukh`: several stand in one row. */
function shortName(name: string): string {
  const words = name.split(' ');
  return words.length > 2 && /^dr\.?$/i.test(words[0]!) ? `Dr ${words.at(-1)}` : name;
}
