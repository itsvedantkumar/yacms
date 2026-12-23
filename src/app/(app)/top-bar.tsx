'use client';

import Form from 'next/form';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { inputClass } from '@/components/input-class';
import { UserMenu } from './user-menu';

type Props = {
  clinicName: string;
  name: string;
  roleLabel: string;
  links: { href: string; label: string }[];
};

/** On the home screen, which has its own search, the bar only names the clinic. */
export function TopBar({ clinicName, ...user }: Props) {
  const pathname = usePathname();
  const query = useSearchParams().get('q') ?? '';
  // Stays on the results screen, so that a typo can be corrected.
  const typed = pathname === '/patients' ? query : '';
  return (
    <header className="border-b border-line bg-white print:hidden">
      {/* As wide as the page below it (layout.tsx). */}
      <div className="mx-auto flex max-w-[1280px] items-center gap-2 px-4 py-1.5 md:gap-4 md:px-8 md:py-2.5">
        {pathname === '/' ? (
          <span className="flex min-h-11 min-w-0 items-center font-[650]">
            {clinicName}
          </span>
        ) : (
          <>
            <Link
              href="/"
              className="-ml-2.5 inline-flex min-h-11 items-center rounded-lg px-2.5 font-semibold text-accent hover:bg-tint md:-ml-3.5 md:px-3.5"
            >
              Home
            </Link>
            <Form
              action="/patients"
              role="search"
              className="min-w-0 max-w-[480px] flex-1"
            >
              <input
                // Empty again on the next screen.
                key={`${pathname}?${typed}`}
                defaultValue={typed}
                type="search"
                name="q"
                required
                minLength={2}
                maxLength={60}
                autoComplete="off"
                aria-label="Find a patient"
                placeholder="Find a patient"
                className={`${inputClass} min-h-11 py-2`}
              />
            </Form>
          </>
        )}
        {/* The key closes the menu after a move to another screen. */}
        <UserMenu key={pathname} {...user} />
      </div>
    </header>
  );
}
