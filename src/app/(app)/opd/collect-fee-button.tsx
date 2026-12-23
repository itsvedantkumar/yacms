'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { PatientLines } from '@/components/patients/patient-hit';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import type { Visit } from '@/services/appointments';
import type { Service } from '@/services/catalog';
import { collectVisitFee } from './actions';
import { FeeFields, useVisitFee } from './fee-fields';

type Props = { visit: Visit; services: Service[] };

/** For a visit that was booked without its fee. Ends on the token and the receipt. */
export function CollectFeeButton(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Collect fee</Button>
      {isOpen && (
        <Dialog title="Collect fee" onClose={() => setIsOpen(false)}>
          <CollectFeeForm {...props} onClose={() => setIsOpen(false)} />
        </Dialog>
      )}
    </>
  );
}

function CollectFeeForm({ visit, services, onClose }: Props & { onClose: () => void }) {
  const isNew = visit.visitType === 'new';
  const fee = useVisitFee(
    services,
    { label: isNew ? 'New visit' : 'Follow-up', paise: visit.feePaise },
    visit.doctor.id
  );
  const form = useForm(collectVisitFee, {
    getInput: () => ({ appointmentId: visit.id, ...fee.input }),
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <div>
        <PatientLines patient={visit.patient} />
        <p className="text-small text-quiet tabular-nums">
          Token {visit.tokenNo}, {visit.doctor.name}, {isNew ? 'new visit' : 'follow-up'}
        </p>
      </div>
      <FeeFields fee={fee} errors={form.errors} />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Collect fee</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
