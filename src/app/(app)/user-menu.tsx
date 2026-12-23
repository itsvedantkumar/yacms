'use client';

import Link from 'next/link';
import { type KeyboardEvent, useEffect, useRef } from 'react';
import { SignOutButton } from '../(auth)/sign-out-button';

type Props = {
  name: string;
  roleLabel: string;
  links: { href: string; label: string }[];
};

const ITEM =
  'flex min-h-11 w-full items-center px-4 text-left hover:bg-tint hover:text-accent focus-visible:-outline-offset-3';

export function UserMenu({ name, roleLabel, links }: Props) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const closeFromOutside = (event: PointerEvent) => {
      const menu = ref.current;
      if (menu && !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener('pointerdown', closeFromOutside);
    return () => document.removeEventListener('pointerdown', closeFromOutside);
  }, []);

  function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
    if (event.key !== 'Escape') return;
    event.currentTarget.open = false;
    event.currentTarget.querySelector('summary')?.focus();
  }

  const [firstName, ...otherNames] = name.split(' ');
  return (
    <details ref={ref} onKeyDown={closeOnEscape} className="relative ml-auto shrink-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-lg px-1 after:-mt-1 after:mr-0.5 after:ml-2.5 after:size-[7px] after:rotate-45 after:border-r-2 after:border-b-2 after:border-quiet [&::-webkit-details-marker]:hidden">
        <span className="max-w-24 truncate md:max-w-none">{firstName}</span>
        <span className="whitespace-pre max-md:sr-only">
          {['', ...otherNames].join(' ')}, {roleLabel}
        </span>
      </summary>
      <div className="absolute top-12 right-0 z-30 w-56 rounded-lg border border-edge bg-white py-1 shadow-lg">
        <p className="px-4 pt-2 pb-1 text-small text-quiet md:hidden">
          {name}, {roleLabel}
        </p>
        {links.map(({ href, label }) => (
          <Link key={href} href={href} className={ITEM}>
            {label}
          </Link>
        ))}
        <div className="mt-1 border-t border-line pt-1">
          <SignOutButton className={ITEM} />
        </div>
      </div>
    </details>
  );
}
