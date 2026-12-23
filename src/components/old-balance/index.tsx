'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatINR } from '@/domain/money';
import { linkButtonClass } from '../button';
import { Notice } from '../notice';
import { sendAction } from '../use-form';
import { checkOldBalance } from './actions';

type OldBalance = {
  owedPaise: number;
  unpaid: { id: number; billNo: string; balancePaise: number }[];
};

/**
 * What a chosen patient still owes, with each unpaid bill to open and collect. Shows
 * nothing when nothing is owed. Give it the patient's id as `key` too.
 */
export function OldBalance({ patientId }: { patientId: number }) {
  const [balance, setBalance] = useState<OldBalance>();
  useEffect(() => {
    let isGone = false;
    void sendAction(checkOldBalance, { patientId }).then(({ data }) => {
      if (!isGone) setBalance(data);
    });
    return () => {
      isGone = true;
    };
  }, [patientId]);

  if (!balance) return null;
  return (
    <div role="status">
      <Notice>
        <p className="font-semibold tabular-nums">
          Old balance: {formatINR(balance.owedPaise)}
        </p>
        <ul>
          {balance.unpaid.map(({ id, billNo, balancePaise }) => (
            <li key={id}>
              <Link
                href={`/bills/${id}?pay=1`}
                className={`${linkButtonClass} tabular-nums`}
              >
                Take {formatINR(balancePaise)} for {billNo}
              </Link>
            </li>
          ))}
        </ul>
      </Notice>
    </div>
  );
}
