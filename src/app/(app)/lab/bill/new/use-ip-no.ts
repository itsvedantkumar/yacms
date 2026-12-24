'use client';

import { useEffect, useState } from 'react';
import type { ActionState } from '@/auth/action';
import { sendAction } from '@/components/use-form';
import { findIpNo } from './actions';

type Found = { patientId: number; state: ActionState<{ ipNo: string | null }> };

/** Looks up whether the chosen patient is admitted now. */
export function useIpNo(patientId: number | undefined): {
  ipNo: string | null;
  isChecking: boolean;
  error?: string;
} {
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    if (patientId === undefined) return;
    let isStale = false;
    void sendAction(findIpNo, { patientId }).then((state) => {
      if (!isStale) setFound({ patientId, state });
    });
    return () => {
      isStale = true;
    };
  }, [patientId]);

  if (!found || found.patientId !== patientId) {
    return { ipNo: null, isChecking: patientId !== undefined };
  }
  const { ok, data, message } = found.state;
  return {
    ipNo: data?.ipNo ?? null,
    isChecking: false,
    error: ok ? undefined : message,
  };
}
