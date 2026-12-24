'use client';

import Form from 'next/form';
import { usePathname, useSearchParams } from 'next/navigation';
import { type KeyboardEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LinkButton } from '@/components/button';
import { Icon } from '@/components/icon';
import { inputClass } from '@/components/input-class';
import { useIsHydrated } from '@/components/use-early-input';
import type { HeaderActions } from './nav';

/** At the top right of every screen, always the same; the title left of it is `Page`'s. */
export function AppHeader({ actions }: { actions: HeaderActions }) {
  return (
    <header data-shell="header" className="shell-bar z-20 pr-3 md:pr-gutter print:hidden">
      <HeaderTools actions={actions} />
    </header>
  );
}

export function HeaderTools({
  actions: { search, register, primary },
}: {
  actions: HeaderActions;
}) {
  const pathname = usePathname();
  const query = useSearchParams().get('q') ?? '';
  // Stays on the results screen, so that a typo can be corrected.
  const typed = pathname === '/patients' ? query : '';
  return (
    <div className="flex items-center gap-2 max-md:gap-0.5">
      {/* The key empties and closes it on the next screen. */}
      {search && <PatientSearch key={`${pathname}?${typed}`} typed={typed} />}
      {register && (
        <LinkButton
          href="/patients/new"
          icon="register"
          className="max-md:w-control max-md:border-transparent"
        >
          <span className="max-md:sr-only">Register</span>
        </LinkButton>
      )}
      {primary && (
        <LinkButton href={primary.href} icon="add" variant="primary">
          {primary.label}
        </LinkButton>
      )}
    </div>
  );
}

const ICON_BUTTON =
  'grid size-control shrink-0 place-items-center rounded-md hover:bg-page lg:hidden';

/** A box on a laptop; on a smaller screen a button that opens it over the header. */
function PatientSearch({ typed }: { typed: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const isHydrated = useIsHydrated();
  const box = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  // An iPhone shows the keyboard only when the box gets the focus during the tap itself.
  function open() {
    flushSync(() => setIsOpen(true));
    box.current!.focus();
  }
  function close() {
    flushSync(() => setIsOpen(false));
    opener.current!.focus();
  }
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && isOpen) close();
  }
  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-label="Open the search"
        aria-expanded={isOpen}
        disabled={!isHydrated}
        onClick={open}
        className={ICON_BUTTON}
      >
        <Icon name="search" size={20} />
      </button>
      <Form
        action="/patients"
        role="search"
        onSubmit={() => setIsOpen(false)}
        onKeyDown={closeOnEscape}
        className={`flex items-center gap-1 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:w-screen max-lg:bg-surface max-lg:pr-1.5 max-lg:pl-gutter lg:w-56 xl:w-search ${isOpen ? '' : 'max-lg:hidden'}`}
      >
        <span className="relative block min-w-0 flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-quiet">
            <Icon name="search" />
          </span>
          <input
            ref={box}
            defaultValue={typed}
            type="search"
            name="q"
            required
            minLength={2}
            maxLength={60}
            autoComplete="off"
            aria-label="Find a patient"
            placeholder="Find a patient"
            className={`${inputClass} pl-10`}
          />
        </span>
        <button
          type="button"
          aria-label="Close the search"
          onClick={close}
          className={ICON_BUTTON}
        >
          <Icon name="close" size={20} />
        </button>
      </Form>
    </>
  );
}
