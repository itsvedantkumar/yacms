import { linkButtonClass } from '@/components/button';
import { StatusBadge } from '@/components/status-badge';
import type { Visit } from '@/services/appointments';

export const VISIT_TYPE_LABELS: Record<Visit['visitType'], string> = {
  new: 'New visit',
  follow_up: 'Follow-up',
};

/** For a booked visit without a bill. One that costs nothing does not wait for money. */
export function FeeBadge({ feePaise }: Pick<Visit, 'feePaise'>) {
  return feePaise > 0 ? (
    <StatusBadge tone="warn">Fee not collected</StatusBadge>
  ) : (
    <StatusBadge tone="quiet">No fee</StatusBadge>
  );
}

/**
 * A link to call only where someone has to be called, because the doctor is away. Only
 * there it also says that there is no number.
 */
export function PhoneNumber({
  phone,
  mustCall,
}: {
  phone: string | null;
  mustCall: boolean;
}) {
  if (!mustCall) return phone && <span className="tabular-nums">{phone}</span>;
  if (!phone) return <span className="text-quiet">No phone number</span>;
  return (
    <a
      href={`tel:+91${phone}`}
      className={`${linkButtonClass} whitespace-nowrap tabular-nums`}
    >
      Call {phone}
    </a>
  );
}
