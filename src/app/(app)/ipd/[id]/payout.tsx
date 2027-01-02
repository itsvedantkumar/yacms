import { type Actor, can } from '@/auth/permissions';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { moneyText } from '@/components/money-text';
import type { PayoutHead, PayoutSplit } from '@/services/payouts';
import { PayoutNote, PayoutRows, type PayoutTotal } from '../payout-rows';
import { removePayout } from './actions';
import { PayoutDialog } from './payout-dialog';

type Props = {
  actor: Actor;
  admissionId: number;
  split: PayoutSplit | undefined;
  total: PayoutTotal;
  /** All of them: one that has left the list may stay in a split it is in. */
  heads: PayoutHead[];
  doctors: { id: number; name: string; isActive: boolean }[];
  clinicName: string;
};

/** Below the money of a stay: how it is shared out. */
export function Payout({
  actor,
  admissionId,
  split,
  total,
  heads,
  doctors,
  clinicName,
}: Props) {
  const canEnter = total.paise > 0 && heads.some(({ isActive }) => isActive);
  if (!split && !canEnter) return null;

  const canChange = can(actor, 'payout.change');
  const rows = split?.rows ?? [];
  const dialog = (
    <PayoutDialog
      admissionId={admissionId}
      saved={rows.map(({ headId, doctorId, amountPaise }) => ({
        headId: String(headId),
        doctorId: String(doctorId ?? ''),
        amount: moneyText(amountPaise),
      }))}
      heads={heads
        .filter(({ id, isActive }) => isActive || rows.some((row) => row.headId === id))
        .map(({ id, name, picksDoctor }) => ({ id, name, picksDoctor }))}
      doctors={doctors
        .filter(({ id, isActive }) => isActive || rows.some((row) => row.doctorId === id))
        .map(({ id, name }) => ({ id, name }))}
      total={total}
      clinicName={clinicName}
      canChange={canChange}
    />
  );
  return (
    <section
      aria-label="Payout split"
      className="grid grid-cols-1 border-t border-line pt-5 print:hidden"
    >
      {split ? (
        <div className="space-y-1">
          <h2 className="mb-2">Payout split</h2>
          <PayoutRows split={split} clinicName={clinicName} />
          <PayoutNote split={split} canChange={canChange} />
          {canChange && (
            <div className="-mb-3 flex gap-x-5">
              {dialog}
              <ConfirmDialog
                trigger="Remove"
                triggerVariant="text"
                title="Remove this payout split?"
                confirmLabel="Remove split"
                action={removePayout}
                input={{ admissionId }}
              >
                <p>The rows are removed. A new split can then be entered.</p>
              </ConfirmDialog>
            </div>
          )}
        </div>
      ) : (
        dialog
      )}
    </section>
  );
}
