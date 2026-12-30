'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const AWAY_MS = 60_000;

/**
 * Brings the numbers up to date when someone comes back to this tab after a while. No
 * timer: asking again and again would keep a free database awake all night.
 */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let leftAt = Infinity;
    async function onChange() {
      if (document.visibilityState === 'hidden') {
        leftAt = Date.now();
        return;
      }
      const wasAway = Date.now() - leftAt > AWAY_MS;
      leftAt = Infinity;
      if (!wasAway || document.querySelector('dialog:modal')) return;
      // Without an answer Next.js would load the page anew and lose the old list with it.
      const answer = await fetch('/api/health', { cache: 'no-store' }).catch(() => null);
      if (answer?.ok && !document.querySelector('dialog:modal')) router.refresh();
    }
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [router]);
  return null;
}
