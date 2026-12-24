'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { linkButtonClass } from './button';
import { Icon } from './icon';

/** Shown only where the pane of a `Split` takes the place of its list. */
export function BackToList({ href }: { href: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  // Choosing a row leaves the page where it was scrolled to, for lists with the pane beside
  // them. Here that would be somewhere in the middle of the pane.
  useEffect(() => {
    const isShown = ref.current!.checkVisibility();
    if (isShown) window.scrollTo(0, 0);
  }, []);
  return (
    <Link
      ref={ref}
      href={href}
      className={`-mt-2.5 mb-2 gap-1.5 @5xl/main:hidden print:hidden ${linkButtonClass}`}
    >
      <Icon name="back" />
      Back to the list
    </Link>
  );
}
