'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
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
                  <Tick
                    item={item}
                    isTicked={isTicked(item)}
                    onToggle={() => toggle(item.chargeId)}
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

function Tick({
  item,
  isTicked,
  onToggle,
}: {
  item: Item;
  isTicked: boolean;
  onToggle: () => void;
}) {
  const { description, qty, unitPricePaise, amountPaise, problem, isAddedToday } = item;
  const details = [
    qty > 1 && `${qty} × ${formatINR(unitPricePaise)}`,
    problem ?? (isAddedToday && 'Already added today'),
  ].filter(Boolean);
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-edge bg-white px-3.5 py-2.5 has-checked:border-accent has-checked:bg-tint has-disabled:cursor-not-allowed has-disabled:border-line has-disabled:text-quiet">
      <input
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 accent-accent"
        checked={isTicked}
        disabled={problem !== null}
        onChange={onToggle}
      />
      <span className="min-w-0 wrap-break-word">
        {description}
        {details.length > 0 && (
          <span className="block text-small text-quiet tabular-nums">
            {details.join('. ')}
          </span>
        )}
      </span>
      <span className="ml-auto whitespace-nowrap tabular-nums">
        {!problem && formatINR(amountPaise)}
      </span>
    </label>
  );
}
