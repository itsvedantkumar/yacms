'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useIsHydrated } from './use-early-input';

/**
 * Rendered by `Page`. The link or button that opened a screen is often gone with the last
 * one, and the browser then leaves the focus nowhere. This puts it on the content, so that
 * Tab goes on from there and a screen reader hears the new screen. A box that starts with
 * the focus keeps it, and so does a page that was loaded afresh: there the first Tab is
 * "Skip to content".
 */
export function FocusOnArrival() {
  // Not only when it is first drawn: "Visit booked" takes over the `Page` of the form.
  const address = `${usePathname()}?${useSearchParams()}`;
  const loadedAt = useRef(useIsHydrated() ? null : address);
  useEffect(() => {
    if (loadedAt.current === address) return;
    loadedAt.current = null;
    if (document.activeElement !== document.body) return;
    document.getElementById('content')!.focus({ preventScroll: true });
  }, [address]);
  return null;
}
