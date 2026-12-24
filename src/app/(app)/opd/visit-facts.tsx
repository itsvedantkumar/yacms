import { linkButtonClass } from '@/components/button';
import type { Visit } from '@/services/appointments';

export const VISIT_TYPE_LABELS: Record<Visit['visitType'], string> = {
  new: 'New visit',
  follow_up: 'Follow-up',
};

/** A link to call only where someone has to be called, because the doctor is away. */
export function PhoneNumber({
  phone,
  mustCall,
}: {
  phone: string | null;
  mustCall: boolean;
}) {
  if (!phone) return <span className="text-quiet">No phone number</span>;
  if (!mustCall) return <span className="tabular-nums">{phone}</span>;
  return (
    <a
      href={`tel:+91${phone}`}
      className={`${linkButtonClass} whitespace-nowrap tabular-nums`}
    >
      Call {phone}
    </a>
  );
}
