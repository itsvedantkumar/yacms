'use server';

import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { can } from '@/auth/permissions';
import { idSchema } from '@/domain/form-schemas';
import { listBills } from '@/services/bills';
import { patientBalance } from '@/services/patient-history';

const ALL = 1000;

export const checkOldBalance = authedAction(
  'dues.read',
  z.object({ patientId: idSchema }),
  async ({ db, actor, input: { patientId } }) => {
    const owedPaise = await patientBalance(db, actor, patientId);
    if (owedPaise <= 0) return;
    const bills = await listBills(db, actor, { patientId, limit: ALL });
    const unpaid = bills
      .filter((bill) => bill.status === 'issued' && !bill.onIpdAccount)
      .filter((bill) => bill.balancePaise > 0)
      .map(({ id, billNo, type, balancePaise }) => ({
        id,
        billNo,
        balancePaise,
        mayTake: can(actor, `payment.take.${type}`),
      }));
    return { data: { owedPaise, unpaid } };
  }
);
