'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import { formatINR } from '@/domain/money';
import type { LastDay } from '@/services/admissions';
import { saveRepeatedCharges } from './actions';

type Item = LastDay['items'][number];
type Props = {
  admissionId: number;
  /** Null when there is nothing left to add again. */
  last: LastDay | null;
  /** Which day, such as "Add yesterday’s charges again". */
  title: string;
};

/** The daily round: the charges of the last day again, less what is unticked. */
export function RepeatCharges({ admissionId, last, title }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  /** The ones the user changed from how they start. */
  const [toggled, setToggled] = useState<number[]>([]);
  const isTicked = ({ chargeId, isAddedToday, problem }: Item) =>
    !problem && isAddedToday === toggled.includes(chargeId);
  const ticked = last?.items.filter(isTicked) ?? [];
  const totalPaise = ticked.reduce((sum, item) => sum + item.amountPaise, 0);

  const close = () => {
    setIsOpen(false);
    setToggled([]);
  };
  const form = useForm(saveRepeatedCharges, {
    getInput: () => ({
      admissionId,
      newestChargeId: last!.newestChargeId,
      chargeIds: ticked.map((item) => item.chargeId),
    }),
    onDone: close,
  });
  const toggle = (id: number) =>
    setToggled(
      toggled.includes(id) ? toggled.filter((other) => other !== id) : [...toggled, id]
    );

  return (
    <>
      {last && (
        <Button className="w-full" onClick={() => setIsOpen(true)}>
          {title}
        </Button>
      )}
      {last && isOpen ? (
        <Dialog title={title} onClose={close}>
          <form onSubmit={form.onSubmit} className="space-y-5">
            <p className="text-quiet">
              At today’s prices. Untick what was not given today.
            </p>
            <ul className="grid gap-2">
              {last.items.map((item) => (
                <li key={item.chargeId}>
                  <TickBox
                    label={item.description}
                    hint={details(item)}
                    end={!item.problem && formatINR(item.amountPaise)}
                    checked={isTicked(item)}
                    disabled={item.problem !== null}
                    onChange={() => toggle(item.chargeId)}
                  />
                </li>
              ))}
            </ul>
            <FormError state={form.state} />
            <DialogButtons>
              <SubmitButton isPending={form.isPending} pendingLabel="Adding…">
                Add {ticked.length} {ticked.length === 1 ? 'charge' : 'charges'},{' '}
                {formatINR(totalPaise)}
              </SubmitButton>
              <Button onClick={close}>Go back</Button>
            </DialogButtons>
          </form>
        </Dialog>
      ) : (
        <>
          {/* Someone else added them all while the list was open. */}
          {!last && <FormError state={form.state} />}
          <p role="status" className="mt-2 text-small text-quiet empty:hidden">
            {form.state.ok && form.state.message}
          </p>
        </>
      )}
    </>
  );
}

const details = ({ qty, unitPricePaise, problem, isAddedToday }: Item) =>
  [
    qty > 1 && `${qty} × ${formatINR(unitPricePaise)}`,
    problem ?? (isAddedToday && 'Already added today'),
  ]
    .filter(Boolean)
    .join('. ');
