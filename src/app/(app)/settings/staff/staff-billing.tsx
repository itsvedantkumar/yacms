'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useIsHydrated } from '@/components/use-early-input';
import { useForm } from '@/components/use-form';
import { changeStaffBilling } from './actions';

/** Who makes bills and takes payments. The tick changes only after a question. */
export function StaffBilling({ isOwnerOnly }: { isOwnerOnly: boolean }) {
  const [isAsking, setIsAsking] = useState(false);
  const isHydrated = useIsHydrated();
  const close = () => setIsAsking(false);
  return (
    <Panel className="max-w-form">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2>Bills and payments</h2>
        <StatusBadge tone={isOwnerOnly ? 'warn' : 'quiet'}>
          {isOwnerOnly ? 'Only the owner bills' : 'Staff may bill'}
        </StatusBadge>
      </div>
      <TickBox
        label="Only the owner makes bills and takes payments in OPD, lab and pharmacy"
        hint="Staff still see and print bills. IPD charges, deposits and discharge stay with the front desk."
        checked={isOwnerOnly}
        disabled={!isHydrated}
        onChange={() => setIsAsking(true)}
      />
      {isAsking && (
        <Dialog
          title={
            isOwnerOnly ? 'Let staff make bills again?' : 'Stop staff from making bills?'
          }
          onClose={close}
        >
          <Question isOwnerOnly={isOwnerOnly} onClose={close} />
        </Dialog>
      )}
    </Panel>
  );
}

function Question({
  isOwnerOnly,
  onClose,
}: {
  isOwnerOnly: boolean;
  onClose: () => void;
}) {
  const form = useForm(changeStaffBilling, {
    getInput: () => ({ staffBilling: isOwnerOnly }),
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <p>
        {isOwnerOnly
          ? 'The front desk, lab and pharmacy can make bills and take payments again at once.'
          : 'Tell them first. The front desk, lab and pharmacy can then no longer make bills or take payments, except for IPD. A bill that someone is typing now is not saved.'}
      </p>
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton
          variant={isOwnerOnly ? 'primary' : 'danger'}
          isPending={form.isPending}
        >
          {isOwnerOnly ? 'Let staff make bills' : 'Only the owner from now on'}
        </SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
