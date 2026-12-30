'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type MouseEvent, useRef } from 'react';
import type { Role } from '@/auth/permissions';
import { Avatar } from '@/components/avatar';
import { BrandMark } from '@/components/brand';
import { Button } from '@/components/button';
import { ROLE_LABELS } from '@/components/format';
import { Icon } from '@/components/icon';
import { useMenuPlace } from '@/components/menu-place';
import { useIsHydrated } from '@/components/use-early-input';
import { SignOutButton } from '../(auth)/sign-out-button';
import type { MenuGroup } from './nav';

export type User = { id: number; name: string; role: Role };
type MenuProps = {
  groups: MenuGroup[];
  /** Bills with money still to come, for whoever may see them. */
  pending: number;
};
type Props = MenuProps & {
  clinicName: string;
  /** Below that name, in a demo. */
  demoLine: string | null;
  user: User;
};

/** At the left of every screen; below 1024 px a bar at the top with a "Menu" button. */
export function AppMenu({ clinicName, demoLine, user, ...menu }: Props) {
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const isHydrated = useIsHydrated();
  const pathSection = sectionOf(usePathname());
  const section = useMenuPlace() ?? pathSection;
  const items = menu.groups.flatMap(({ items }) => items);
  const current =
    [...items.map(({ href }) => href), PASSWORD].find(
      (href) => sectionOf(href) === section
    ) ??
    // A doctor has no IPD entry: there the summaries of a stay belong to Home.
    (section === 'ipd' ? '/' : undefined);
  const brand = <MenuBrand clinicName={clinicName} demoLine={demoLine} />;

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
      <div className="bg-surface max-lg:hidden print:hidden">
        <div
          data-shell="menu"
          className="sticky top-0 flex h-dvh flex-col overflow-y-auto border-r border-line px-3.5 pb-4"
        >
          <div className="flex min-h-header shrink-0 items-center px-2 py-2">{brand}</div>
          <MenuList {...menu} current={current} />
        </div>
      </div>
      <div
        data-shell="menu-button"
        className={`${BAR} sticky top-0 z-10 lg:hidden print:hidden`}
      >
        {brand}
        <Button
          ref={opener}
          aria-haspopup="dialog"
          disabled={!isHydrated}
          onClick={open}
          className="shrink-0"
        >
          Menu
        </Button>
      </div>
      <dialog
        ref={drawer}
        aria-label="Menu"
        tabIndex={-1}
        onClick={closeOnLeaving}
        // By itself Safari gives it back to nothing: a click does not focus a button there.
        onClose={() => opener.current!.focus()}
        className="mb-auto max-h-dvh w-full max-w-none overflow-y-auto bg-surface shadow-dialog outline-none backdrop:bg-ink/45"
      >
        {/* The bar again, so that "Close" stands where "Menu" was. */}
        <div className={`${BAR} sticky top-0 z-1`}>
          {brand}
          <Button
            aria-label="Close the menu"
            onClick={() => drawer.current!.close()}
            className="shrink-0"
          >
            Close
          </Button>
        </div>
        <div data-shell="menu" className="flex flex-col px-gutter pb-4">
          <div className="flex items-center gap-3 border-b border-line px-2.5 py-3">
            <Avatar {...user} size="lg" />
            <UserName user={user} />
          </div>
          <MenuList {...menu} current={current} />
        </div>
      </dialog>
    </>
  );
}

const BAR =
  'flex h-header items-center justify-between gap-3 border-b border-line bg-surface px-gutter';
const PASSWORD = '/change-password';

/**
 * `lab` of `/lab/bills`: no two entries of the menu share one. Where the address does not
 * tell, as on `/bills/5`, the page does (`Page menu`).
 */
function sectionOf(path: string): string {
  const section = path.split('/')[1]!;
  return section === 'statement' ? 'patients' : section;
}

export function MenuBrand({
  clinicName,
  demoLine,
}: Pick<Props, 'clinicName' | 'demoLine'>) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <BrandMark />
      <div className="min-w-0">
        <p className="line-clamp-2 text-title leading-5 font-semibold wrap-break-word">
          {clinicName}
        </p>
        {demoLine && <p className="text-tiny text-quiet">{demoLine}</p>}
      </div>
    </div>
  );
}

/** The name of whoever is signed in, and what they are here. */
export function UserName({ user }: { user: User }) {
  return (
    <div className="min-w-0">
      <p className="truncate font-medium" title={user.name}>
        {user.name}
      </p>
      <p className="text-small text-quiet first-letter:uppercase">
        {ROLE_LABELS[user.role]}
      </p>
    </div>
  );
}

const ENTRY =
  'group flex min-h-9.5 w-full items-center gap-3 rounded-md px-2.5 font-medium text-text -outline-offset-2 hover:bg-ground aria-[current]:bg-tint aria-[current]:text-accent-dark max-lg:min-h-control pointer-coarse:min-h-control';
const ENTRY_ICON = 'text-quiet group-aria-[current]:text-accent';

/** The menu itself, as tall as its box or its entries. `current` is the active address. */
export function MenuList({ groups, pending, current }: MenuProps & { current?: string }) {
  return (
    <nav aria-label="Main menu" className="flex flex-1 flex-col">
      {groups.map(({ title, items }) => (
        <div key={title}>
          <p className="px-2.5 pt-4 pb-1.5 text-tiny font-medium text-quiet">{title}</p>
          <ul aria-label={title} className="grid gap-0.5">
            {items.map(({ href, label, icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={href === current ? 'page' : undefined}
                  className={ENTRY}
                >
                  <span className={ENTRY_ICON}>
                    <Icon name={icon} />
                  </span>
                  {label}
                  {href === '/dues' && pending > 0 && (
                    <span className="ml-auto min-w-6 rounded-full bg-warn-tint px-1.5 text-center text-tiny leading-6 font-semibold text-warn tabular-nums">
                      <span className="sr-only"> </span>
                      {pending}
                      <span className="sr-only"> {pending === 1 ? 'bill' : 'bills'}</span>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="mt-auto pt-6">
        <div className="grid gap-0.5 border-t border-line pt-3">
          <Link
            href={PASSWORD}
            aria-current={current === PASSWORD ? 'page' : undefined}
            className={ENTRY}
          >
            <span className={ENTRY_ICON}>
              <Icon name="key" />
            </span>
            Change password
          </Link>
          <SignOutButton className={ENTRY}>
            <span className={ENTRY_ICON}>
              <Icon name="signOut" />
            </span>
            Sign out
          </SignOutButton>
        </div>
      </div>
    </nav>
  );
}
