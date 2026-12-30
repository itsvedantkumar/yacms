'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { type User, UserName } from './app-menu';
import type { StartHref } from './nav';
import { PatientSearch } from './patient-search';
import { useSearchedText } from './searched-text';

type Props = {
  user: User;
  canSearch: boolean;
  canRegister: boolean;
  /** What Alt+N opens. */
  job: { href: StartHref } | null;
};

/** At the top of every screen: the patient search, and who is signed in. */
export function AppHeader({ user, canSearch, canRegister, job }: Props) {
  const pathname = usePathname();
  const search = useSearchParams().get('s') ?? '';
  // Stays on the results screen, so that a typo can be corrected.
  const searched = useSearchedText();
  return (
    <header
      data-shell="header"
      className={`z-9 bg-ground lg:sticky lg:top-0 print:hidden ${canSearch ? '' : 'max-lg:hidden'}`}
    >
      <div className="flex max-w-page items-center gap-5 px-gutter max-lg:pt-3 max-lg:pb-1 lg:h-header">
        {canSearch && (
          <div className="w-full lg:max-w-search">
            {/* The key empties and closes it on the next screen. */}
            <PatientSearch
              key={`${pathname}?${search}`}
              initial={searched}
              canRegister={canRegister}
            />
          </div>
        )}
        <div className="ml-auto flex min-w-0 items-center gap-2.5 text-right max-lg:hidden">
          <UserName user={user} />
          <Avatar
            {...user}
            size="lg"
            className="border-2 border-surface ring-1 ring-line-strong"
          />
        </div>
      </div>
      {job && <StartShortcut href={job.href} />}
    </header>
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

/**
 * Alt+N opens an empty form for the next person from every screen, also from that same form
 * with someone in it. What was typed there is given up only after a question.
 */
function StartShortcut({ href }: { href: StartHref }) {
  const router = useRouter();
  const hasTyped = useHasTyped();
  const isHere = usePathname() === href;
  const isPlain = useSearchParams().size === 0;
  const [isAsking, setIsAsking] = useState(false);
  // The form is a new one when the address is another one (`formKey`).
  const address = isHere && isPlain ? `${href}?again=1` : href;

  const start = useEffectEvent(() => {
    if (isHere && hasTyped.current) setIsAsking(true);
    else router.push(address);
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const { code, altKey, ctrlKey, metaKey, shiftKey, repeat } = event;
      // The place of the key: on a Mac, Alt makes another letter of it.
      if (code !== 'KeyN' || !altKey || ctrlKey || metaKey || shiftKey) return;
      event.preventDefault();
      // Not from behind an open window.
      if (!repeat && !document.querySelector('dialog:modal')) start();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!isAsking) return null;
  return (
    <Dialog title="Start again?" isNarrow onClose={() => setIsAsking(false)}>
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
  );
}
