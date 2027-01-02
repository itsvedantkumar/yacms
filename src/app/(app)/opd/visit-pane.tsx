import { type Actor, can } from '@/auth/permissions';
import { LinkButton } from '@/components/button';
import { formatClock, formatDateTime, formatTime } from '@/components/format';
import { Notice } from '@/components/notice';
import { ReviewButton, ReviewCodeButton } from '@/components/patients/message-buttons';
import { CollectButton } from '@/components/payments/collect-dialog';
import { StatusBadge } from '@/components/status-badge';
import { canAddItems } from '@/domain/billing';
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
  /** The saved review link, drawn. `null` without one. */
  reviewCode: { size: number; path: string } | null;
};

/** One visit: who it is, its fee or its bill, and what else can be done with it. */
export function VisitPane({
  actor,
  visit,
  bill,
  services,
  today,
  isAway,
  reviewCode,
}: Props) {
  const { patient } = visit;
  const isCancelled = visit.status === 'cancelled';
  const isOver = visit.date < today;
  const mustCall = isAway && !isCancelled;
  const canAdd =
    !mustCall && can(actor, 'bill.create.opd') && canAddItems(visit.date, today);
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
      {!mustCall && <Review visit={visit} today={today} reviewCode={reviewCode} />}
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
    <section aria-label={`Visit of ${patient.name}`} className="grid grid-cols-1 gap-5">
      {bill && !isCancelled ? (
        <BillPane
          actor={actor}
          view={bill}
          about={about}
          notice={notice}
          mustCall={mustCall}
        >
          {canAdd && (
            <CollectButton
              name={patient.name}
              variant="secondary"
              what={{
                bill: sumsOf(bill.bill),
                doctorId: visit.doctor.id,
                services: bill.bill.taxed
                  ? services.filter(({ gstRateBp }) => gstRateBp === 0)
                  : services,
              }}
            />
          )}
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
                <div>
                  <FeeBadge feePaise={visit.feePaise} />
                  <p className="mt-1 text-amount font-semibold tabular-nums">
                    {formatINR(visit.feePaise)}
                  </p>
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

/** Only what the window needs: the rest of the bill does not go to the browser. */
const sumsOf = ({
  id,
  paidPaise,
  subtotalPaise,
  discountPaise,
  taxablePaise,
  taxPaise,
  roundOffPaise,
  totalPaise,
}: BillView['bill']) => ({
  ...{ id, paidPaise, subtotalPaise, discountPaise },
  ...{ taxablePaise, taxPaise, roundOffPaise, totalPaise },
});

/** Without the form, for staff who may not bill. */
function FeeToCome({ feePaise }: Pick<Visit, 'feePaise'>) {
  if (feePaise > 0) return <FeeForOwner />;
  return (
    <div>
      <FeeBadge feePaise={feePaise} />
    </div>
  );
}

function Review({
  visit,
  today,
  reviewCode,
}: Pick<Props, 'visit' | 'today' | 'reviewCode'>) {
  const { id, canAskReview, reviewAskedAt } = visit;
  const isToday = reviewAskedAt && istDate(reviewAskedAt) === today;
  return (
    <>
      {reviewAskedAt ? (
        <p className="basis-full text-small text-quiet tabular-nums">
          Review asked{' '}
          {isToday ? formatClock(reviewAskedAt) : formatDateTime(reviewAskedAt)}
        </p>
      ) : (
        canAskReview && <ReviewButton visitId={id} />
      )}
      {canAskReview && reviewCode && <ReviewCodeButton code={reviewCode} />}
    </>
  );
}
