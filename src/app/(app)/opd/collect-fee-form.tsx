'use client';

import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import type { Visit } from '@/services/appointments';
import type { Service } from '@/services/catalog';
import { collectVisitFee } from './actions';
import { FeeFields, useVisitFee } from './fee-fields';
import { FeeBadge, VISIT_TYPE_LABELS } from './visit-facts';

/** For a visit that was booked without its fee. The bill then takes its place. */
export function CollectFeeForm({
  visit,
  services,
}: {
  visit: Visit;
  services: Service[];
}) {
  const fee = useVisitFee(
    services,
    { label: VISIT_TYPE_LABELS[visit.visitType], paise: visit.feePaise },
    visit.doctor.id
  );
  const form = useForm(collectVisitFee, {
    getInput: () => ({ appointmentId: visit.id, ...fee.input }),
  });
  // Until an item is added.
  const isFree = visit.feePaise === 0 && fee.lines.length === 0;
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      {isFree && (
        <div>
          <FeeBadge feePaise={visit.feePaise} />
        </div>
      )}
      <FeeFields fee={fee} errors={form.errors} />
      <FormError state={form.state} />
      {!isFree && (
        <SubmitButton isPending={form.isPending} sticky payments={fee.input.payments}>
          Collect fee
        </SubmitButton>
      )}
    </form>
  );
}
