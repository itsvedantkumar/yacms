'use client';

import { useState } from 'react';
import { Button, LinkButton } from '@/components/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Dialog, DialogButtons } from '@/components/dialog';
import type { Visit } from '@/services/appointments';
import { cancelVisit } from './actions';
import { QUIET_BUTTON } from './quiet-button';

export function CancelVisitButton({ visit }: { visit: Visit }) {
  const title = `Cancel token ${visit.tokenNo}, ${visit.patient.name}?`;
  if (visit.bill) return <CancelBillFirst title={title} billId={visit.bill.id} />;
  return (
    <ConfirmDialog
      trigger="Cancel visit"
      triggerClassName={QUIET_BUTTON}
      title={title}
      confirmLabel="Cancel this visit"
      action={cancelVisit}
      input={{ appointmentId: visit.id }}
      withReason
    >
      <p>The place is free again. The token number is not given to anyone else.</p>
    </ConfirmDialog>
  );
}

/** The server refuses it too; said here before anyone types a reason. */
function CancelBillFirst({ title, billId }: { title: string; billId: number }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button variant="danger" className={QUIET_BUTTON} onClick={() => setIsOpen(true)}>
        Cancel visit
      </Button>
      {isOpen && (
        <Dialog title={title} onClose={() => setIsOpen(false)}>
          <div className="space-y-5">
            <p>This visit has a bill. Ask the owner to cancel the bill first.</p>
            <DialogButtons>
              <LinkButton href={`/bills/${billId}`}>Open the bill</LinkButton>
              <Button onClick={() => setIsOpen(false)}>Go back</Button>
            </DialogButtons>
          </div>
        </Dialog>
      )}
    </>
  );
}
