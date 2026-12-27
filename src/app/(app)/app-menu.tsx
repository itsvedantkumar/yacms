'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type MouseEvent, useRef } from 'react';
import type { Role } from '@/auth/permissions';
import { BrandMark } from '@/components/brand';
import { ROLE_LABELS } from '@/components/format';
import { Icon } from '@/components/icon';
import { useMenuPlace } from '@/components/menu-place';
import { useIsHydrated } from '@/components/use-early-input';
import { SignOutButton } from '../(auth)/sign-out-button';
import type { MenuItem } from './nav';

type Props = {
  clinicName: string;
  user: { name: string; role: Role };
  items: MenuItem[];
};

/** At the left of every screen; below 1024 px behind the "Menu" button. */
export function AppMenu(props: Props) {
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const isHydrated = useIsHydrated();
  const pathSection = sectionOf(usePathname());
  const section = useMenuPlace() ?? pathSection;
  const current =
    [...props.items.map(({ href }) => href), PASSWORD].find(
      (href) => sectionOf(href) === section
    ) ??
    // A doctor has no IPD entry: there the summaries of a stay belong to Home.
    (section === 'ipd' ? '/' : undefined);

  function open() {
    drawer.current!.showModal();
    // Not its first link, which would look like the chosen one.
    drawer.current!.focus();
  }
  function closeOnLeaving({ target, currentTarget }: MouseEvent<HTMLDialogElement>) {
    const isBackdrop = target === currentTarget;
    if (isBackdrop || (target as Element).closest('a')) currentTarget.close();
  }
  return (
    <>
      <div className="row-span-full bg-menu max-lg:hidden print:hidden">
        <div className="sticky top-0 h-dvh w-menu overflow-y-auto">
          <MenuPanel {...props} current={current} />
        </div>
      </div>
      <div
        data-shell="menu-button"
        className="shell-bar z-10 min-w-0 gap-0.5 pl-1.5 lg:hidden print:hidden"
      >
        <button
          ref={opener}
          type="button"
          aria-label="Menu"
          aria-haspopup="dialog"
          disabled={!isHydrated}
          onClick={open}
          className="grid size-control shrink-0 place-items-center rounded-md -outline-offset-2 hover:bg-page"
        >
          <Icon name="menu" size={20} />
        </button>
        {/* On a tablet the title of the page stands here. */}
        <span className="line-clamp-2 min-w-0 text-small font-semibold wrap-break-word md:hidden">
          {props.clinicName}
        </span>
      </div>
      <dialog
        ref={drawer}
        aria-label="Menu"
        tabIndex={-1}
        onClick={closeOnLeaving}
        // By itself Safari gives it back to nothing: a click does not focus a button there.
        onClose={() => opener.current!.focus()}
        className="h-dvh max-h-none w-menu overflow-visible bg-menu outline-none backdrop:bg-ink/50"
      >
        <div className="h-full overflow-y-auto">
          <MenuPanel {...props} current={current} />
        </div>
        <button
          type="button"
          aria-label="Close the menu"
          onClick={() => drawer.current!.close()}
          className="absolute top-2 left-full ml-2 grid size-control place-items-center rounded-md bg-menu text-white -outline-offset-4 focus-visible:outline-white"
        >
          <Icon name="close" size={20} />
        </button>
      </dialog>
    </>
  );
}

const PASSWORD = '/change-password';

/**
 * `lab` of `/lab/bills`: no two entries of the menu share one. Where the address does not
 * tell, as on `/bills/5`, the page does (`Page menu`).
 */
function sectionOf(path: string): string {
  const section = path.split('/')[1]!;
  return section === 'statement' ? 'patients' : section;
}

const ENTRY =
  'flex h-control w-full items-center gap-3 rounded-sm px-2.5 font-medium -outline-offset-2 hover:bg-menu-active hover:text-white aria-[current]:bg-menu-active aria-[current]:text-white';

/** The menu itself, as tall as its box or its entries. `current` is the active address. */
export function MenuPanel({
  clinicName,
  user,
  items,
  current,
}: Props & { current?: string }) {
  return (
    <nav
      aria-label="Main menu"
      data-shell="menu"
      className="flex min-h-full flex-col gap-0.5 bg-menu p-2.5 pt-4 text-menu-ink"
    >
      <div className="mb-3 flex items-center gap-3 px-1.5 text-white">
        <BrandMark />
        <span className="line-clamp-2 min-w-0 leading-5 font-semibold wrap-break-word">
          {clinicName}
        </span>
      </div>
      {items.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? 'page' : undefined}
          className={ENTRY}
        >
          <Icon name={icon} />
          {label}
        </Link>
      ))}
      <div className="mt-auto pt-6">
        <div className="border-t border-menu-line px-2.5 pt-3 pb-1.5">
          <p className="truncate font-medium text-white" title={user.name}>
            {user.name}
          </p>
          <p className="text-small first-letter:uppercase">{ROLE_LABELS[user.role]}</p>
        </div>
        <Link
          href={PASSWORD}
          aria-current={current === PASSWORD ? 'page' : undefined}
          className={ENTRY}
        >
          <Icon name="key" />
          Change password
        </Link>
        <SignOutButton className={ENTRY}>
          <Icon name="signOut" />
          Sign out
        </SignOutButton>
      </div>
    </nav>
  );
}
