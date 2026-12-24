import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { formatINR } from '@/domain/money';
import type { AdmissionView } from '@/services/admissions';
import { removeThisCharge } from './actions';

type Charge = AdmissionView['charges'][number];

/**
 * Day by day with a subtotal, and on a phone too in one line each, because a stay has
 * many. Latest first, so that a new charge appears right under the form.
 */
export function Charges({ view: { admission, charges } }: { view: AdmissionView }) {
  const isOpen = admission.status === 'admitted';
  const days = Map.groupBy(charges.toReversed(), (charge) => charge.chargedOn);
  return (
    <section>
      <h2 className="mb-3">Charges</h2>
      {days.size === 0 ? (
        <EmptyState title={isOpen ? 'No charges yet' : 'No charges'}>
          {isOpen && 'Choose a service above to add the first one.'}
        </EmptyState>
      ) : (
        <div className="-mx-gutter">
          <table className="w-full border-collapse">
            <caption className="sr-only">Charges</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Charge</th>
                <th scope="col">Amount</th>
                {isOpen && <th scope="col">Remove</th>}
              </tr>
            </thead>
            {[...days].map(([day, ofDay]) => (
              <Day key={day} day={day} charges={ofDay} isOpen={isOpen} />
            ))}
          </table>
        </div>
      )}
    </section>
  );
}

const AMOUNT = 'pl-3 text-right whitespace-nowrap tabular-nums last:pr-gutter';

function Day({
  day,
  charges,
  isOpen,
}: {
  day: string;
  charges: Charge[];
  isOpen: boolean;
}) {
  const totalPaise = charges
    .filter((charge) => charge.removedAt === null)
    .reduce((sum, charge) => sum + charge.amountPaise, 0);
  return (
    <tbody>
      <tr className="border-y border-line bg-page font-semibold">
        <th scope="rowgroup" className="h-9 pl-gutter text-left font-semibold">
          {formatDay(day)}
        </th>
        <td className={AMOUNT}>{formatINR(totalPaise)}</td>
        {isOpen && <td />}
      </tr>
      {charges.map((charge) => (
        <ChargeRow key={charge.id} charge={charge} isOpen={isOpen} />
      ))}
    </tbody>
  );
}

function ChargeRow({ charge, isOpen }: { charge: Charge; isOpen: boolean }) {
  const isRemoved = charge.removedAt !== null;
  const struck = isRemoved ? 'line-through' : '';
  return (
    <tr className={`border-b border-line-soft ${isRemoved ? 'text-quiet' : ''}`}>
      <td className="h-11 py-1.5 pl-gutter wrap-anywhere">
        <span className={struck}>{charge.description}</span>{' '}
        {charge.qty > 1 && (
          <span
            className={`text-small whitespace-nowrap text-quiet tabular-nums max-md:block md:ml-2 ${struck}`}
          >
            {charge.qty} × {formatINR(charge.unitPricePaise)}
          </span>
        )}
        {isRemoved && (
          <div className="text-small">
            Removed by {charge.removedByName}: {charge.removeReason}
          </div>
        )}
      </td>
      <td className={AMOUNT}>
        <span className={struck}>{formatINR(charge.amountPaise)}</span>
      </td>
      {isOpen && (
        // As wide as the button, whose words end where the page ends.
        <td className="w-px px-1 text-right lg:pr-3">
          {!isRemoved && <RemoveButton charge={charge} />}
        </td>
      )}
    </tr>
  );
}

function RemoveButton({ charge }: { charge: Charge }) {
  return (
    <ConfirmDialog
      trigger="Remove"
      triggerVariant="quiet"
      title="Remove this charge?"
      confirmLabel="Remove charge"
      action={removeThisCharge}
      input={{ chargeId: charge.id }}
      withReason
    >
      <p>
        {charge.description}, {formatINR(charge.amountPaise)}. It stays in the list,
        struck through, and is not billed.
      </p>
    </ConfirmDialog>
  );
}
