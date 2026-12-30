import { type Actor, can } from '@/auth/permissions';
import { LinkButton } from '@/components/button';
import { formatClock, formatDateTime, formatTime } from '@/components/format';
import { Notice } from '@/components/notice';
import { ReviewButton } from '@/components/patients/message-buttons';
import { CollectButton } from '@/components/payments/collect-dialog';
import { StatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import type { Visit } from '@/services/appointments';
import type { BillView } from '@/services/bills';
import type { Service } from '@/services/catalog';
import { BillPane, PaneHead } from '../bills/bill-pane';
import { CancelVisitButton } from './cancel-visit-button';

import { shortDay } from './day-label';
import { FeeForOwner } from './fee-for-owner';
import { FeeBadge, PhoneNumber, VISIT_TYPE_LABELS } from './visit-facts';

type Props = {
  actor: Actor;
  visit: Visit;
  /** Of the visit, once its fee was collected. */
  bill: BillView | null;
  services: Service[];
  today: string;
  isAway: boolean;
};

/** One visit: who it is, its fee or its bill, and what else can be done with it. */
export function VisitPane({ actor, visit, bill, services, today, isAway }: Props) {
  const { patient } = visit;
  const isCancelled = visit.status === 'cancelled';
  const isOver = visit.date < today;
  const mustCall = isAway && !isCancelled;
  const about = (
    <>
      <p>
        Token {visit.tokenNo}, {VISIT_TYPE_LABELS[visit.visitType].toLowerCase()},{' '}
        {visit.doctor.name}, {shortDay(visit.date, today)},{' '}
        <span className="whitespace-nowrap">{formatTime(visit.startTime)}</span>
      </p>
      {mustCall && (
        <p>
          <PhoneNumber phone={patient.phone} mustCall />
        </p>
      )}
    </>
  );
  const notice = mustCall && (
    <Notice>
      {isOver
        ? 'The doctor was away on this day. Call the patient and book a new visit.'
        : 'The doctor is away on this day. Call the patient and move the visit.'}
    </Notice>
  );
  const changes = !isCancelled && (
    <>
      {!mustCall && <Review visit={visit} today={today} />}
      {!isOver && (
        <LinkButton
          href={`/opd/${visit.id}/move`}
          variant={isAway ? 'primary' : 'secondary'}
        >
          Move visit
        </LinkButton>
      )}
      <CancelVisitButton visit={visit} />
    </>
  );
  return (
    <section aria-label={`Visit of ${patient.name}`} className="space-y-5">
      {bill && !isCancelled ? (
        <BillPane
          actor={actor}
          view={bill}
          about={about}
          notice={notice}
          mustCall={mustCall}
        >
          {changes}
        </BillPane>
      ) : (
        <>
          <PaneHead patient={patient} mustCall={mustCall}>
            {about}
          </PaneHead>
          {notice}
          {isCancelled && (
            <div className="space-y-1">
              <StatusBadge tone="quiet">Cancelled</StatusBadge>
              <p className="wrap-break-word">{visit.cancelReason}</p>
            </div>
          )}
          {!isCancelled &&
            !isAway &&
            (can(actor, 'bill.create.opd') ? (
              <div className="grid gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-number font-semibold tabular-nums">
                    {formatINR(visit.feePaise)}
                  </span>
                  <FeeBadge feePaise={visit.feePaise} />
                </div>
                <CollectButton
                  name={patient.name}
                  variant={visit.feePaise > 0 ? 'primary' : 'secondary'}
                  what={{ visit: { ...visit, doctorId: visit.doctor.id }, services }}
                />
              </div>
            ) : (
              <FeeToCome feePaise={visit.feePaise} />
            ))}
          <div className="flex flex-wrap gap-2 *:grow empty:hidden">{changes}</div>
        </>
      )}
    </section>
  );
}

/** Without the form, for staff who may not bill. */
function FeeToCome({ feePaise }: Pick<Visit, 'feePaise'>) {
  if (feePaise > 0) return <FeeForOwner />;
  return (
    <div>
      <FeeBadge feePaise={feePaise} />
    </div>
  );
}

function Review({ visit, today }: Pick<Props, 'visit' | 'today'>) {
  const { id, canAskReview, reviewAskedAt } = visit;
  if (!reviewAskedAt) return canAskReview && <ReviewButton visitId={id} />;
  const isToday = istDate(reviewAskedAt) === today;
  return (
    <p className="basis-full text-small text-quiet tabular-nums">
      Review asked {isToday ? formatClock(reviewAskedAt) : formatDateTime(reviewAskedAt)}
    </p>
  );
}
