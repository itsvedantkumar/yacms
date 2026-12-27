'use client';

import Form from 'next/form';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  type ComponentProps,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { Button, LinkButton } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { Icon } from '@/components/icon';
import { inputClass } from '@/components/input-class';
import { useIsHydrated } from '@/components/use-early-input';
import type { HeaderActions } from './nav';

/** At the top right of every screen, always the same; the title left of it is `Page`'s. */
export function AppHeader({ actions }: { actions: HeaderActions }) {
  return (
    <header data-shell="header" className="shell-bar z-20 pr-2 md:pr-gutter print:hidden">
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
  const hasTyped = useHasTyped();
  return (
    <div className="flex items-center gap-2 max-md:gap-0.5">
      {/* The key empties and closes it on the next screen. */}
      {search && <PatientSearch key={`${pathname}?${typed}`} typed={typed} />}
      {register && (
        <StartButton
          href="/patients/new"
          hasTyped={hasTyped}
          icon="register"
          className="max-md:w-control max-md:border-transparent"
        >
          <span className="max-md:sr-only">Register</span>
        </StartButton>
      )}
      {primary && (
        <StartButton
          href={primary.href}
          hasTyped={hasTyped}
          hasShortcut
          icon="add"
          variant="primary"
          // Narrow and without the plus sign on a phone: the clinic's name needs the room.
          className="max-md:px-2 max-md:*:hidden"
        >
          {primary.label}
        </StartButton>
      )}
    </div>
  );
}

/** Whether something was typed or chosen on this page, outside the header. */
function useHasTyped(): RefObject<boolean> {
  const address = `${usePathname()}?${useSearchParams()}`;
  const hasTyped = useRef(false);
  useEffect(() => {
    hasTyped.current = false;
    function note({ target }: Event) {
      if (!(target as Element).closest('[data-shell="header"]')) hasTyped.current = true;
    }
    // On the document, because a dialog is not inside the page.
    document.addEventListener('input', note);
    return () => document.removeEventListener('input', note);
  }, [address]);
  return hasTyped;
}

type StartButtonProps = Omit<ComponentProps<typeof LinkButton>, 'href'> & {
  href: string;
  hasTyped: RefObject<boolean>;
  /** Alt+N presses it, from anywhere on the screen. */
  hasShortcut?: boolean;
};

/** Alt+N presses the link that gets this ref, but not from behind an open dialog. */
function useShortcut(isOn: boolean): RefObject<HTMLAnchorElement | null> {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!isOn) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      const { code, altKey, ctrlKey, metaKey, shiftKey, repeat } = event;
      // The place of the key: on a Mac, Alt makes another letter of it.
      if (code !== 'KeyN' || !altKey || ctrlKey || metaKey || shiftKey) return;
      event.preventDefault();
      if (!repeat && !document.querySelector('dialog:modal')) link.current!.click();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOn]);
  return link;
}

/**
 * Opens an empty form for the next person, also from that same form with someone in it.
 * What was typed there is given up only after a question.
 */
function StartButton({ href, hasTyped, hasShortcut = false, ...look }: StartButtonProps) {
  const router = useRouter();
  const link = useShortcut(hasShortcut);
  const isHere = usePathname() === href;
  const isPlain = useSearchParams().size === 0;
  const [isAsking, setIsAsking] = useState(false);
  // The form is a new one when the address is another one (`formKey`).
  const address = isHere && isPlain ? `${href}?again=1` : href;
  return (
    <>
      <LinkButton
        ref={link}
        title={hasShortcut ? 'Alt+N' : undefined}
        aria-keyshortcuts={hasShortcut ? 'Alt+N' : undefined}
        href={address}
        onNavigate={(event) => {
          if (!isHere || !hasTyped.current) return;
          event.preventDefault();
          setIsAsking(true);
        }}
        {...look}
      />
      {isAsking && (
        <Dialog title="Start again?" onClose={() => setIsAsking(false)}>
          <div className="space-y-5">
            <p>What you typed is lost.</p>
            <DialogButtons>
              <Button
                variant="danger"
                onClick={() => {
                  setIsAsking(false);
                  router.push(address);
                }}
              >
                Start again
              </Button>
              <Button onClick={() => setIsAsking(false)}>Go back</Button>
            </DialogButtons>
          </div>
        </Dialog>
      )}
    </>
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
