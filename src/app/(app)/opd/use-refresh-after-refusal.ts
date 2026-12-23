'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ActionState } from '@/auth/action';

/** Someone else may have taken the last place: show what is free now. */
export function useRefreshAfterRefusal(state: ActionState) {
  const router = useRouter();
  useEffect(() => {
    if (!state.ok && state.message && !state.fieldErrors) router.refresh();
  }, [state, router]);
}
