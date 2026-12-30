import { Avatar } from '@/components/avatar';
import { LinkButton } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { formatTime } from '@/components/format';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { StatusBadge } from '@/components/status-badge';
import type { OpdDoctor } from '@/services/appointments';
import { countBooked, patientsAre } from './booked';
import { tokenGroups } from './token-groups';
import { type CollectRights, TokenTable } from './token-table';

type Props = CollectRights & {
  doctor: OpdDoctor;
  date: string;
  isPast: boolean;
  /** The visit that is open beside the list. */
  visitId?: number;
};

/** One doctor's sittings of the day, each a card with its visits by token. */
export function DoctorDay({ doctor, date, isPast, visitId, ...rights }: Props) {
  const { id, name, speciality, isAway, sittings } = doctor;
  const booked = countBooked(sittings);
  return (
    <>
      {isAway && booked > 0 && (
        <Notice>
          {patientsAre(booked)} booked on this day. Call them and{' '}
          {isPast ? 'book new visits' : 'move each visit'}.
        </Notice>
      )}
      {sittings.map((sitting) => {
        const time = `${formatTime(sitting.startTime)} to ${formatTime(sitting.endTime)}`;
        const taken = countBooked([sitting]);
        return (
          <section key={sitting.id} aria-label={`${name}, ${time}`}>
            <Panel isFlush>
              <div className="card-head">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar id={id} name={name} className="phone:hidden" />
                  <div className="min-w-0 tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2>{time}</h2>
                      {isAway && <StatusBadge tone="warn">Doctor away</StatusBadge>}
                    </div>
                    <p className="text-small text-quiet">
                      {name}, {speciality}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 tabular-nums phone:w-full phone:justify-between">
                  <span className="text-quiet">
                    {taken} of {sitting.maxPatients} booked
                  </span>
                  {taken > 0 && (
                    <LinkButton
                      href={`/opd/sittings/${sitting.id}/print?date=${date}`}
                      icon="print"
                    >
                      Print list
                    </LinkButton>
                  )}
                </div>
              </div>
              {sitting.visits.length === 0 ? (
                <div className="border-t border-line">
                  <EmptyState title="No visits booked" />
                </div>
              ) : (
                <TokenTable
                  caption="Visits by token"
                  opens="visit"
                  groups={tokenGroups([{ ...doctor, sittings: [sitting] }])}
                  hasHeads={false}
                  currentId={visitId}
                  {...rights}
                />
              )}
            </Panel>
          </section>
        );
      })}
    </>
  );
}
