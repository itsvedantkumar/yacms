import Link from 'next/link';
import type { ReactNode } from 'react';
import type { BillType } from '@/services/bills/insert';
import { Avatar } from './avatar';
import { FocusOnArrival } from './focus-on-arrival';
import { Icon } from './icon';
import { MenuPlace } from './menu-place';

type Props = {
  /** The screen's one job, such as "New visit", or the name of its menu entry: "OPD". */
  title: string;
  /** A quiet line below the title: the day, or a patient ID. */
  subtitle?: ReactNode;
  /** Whose paper or form it is, in place of the subtitle. */
  patientName?: string;
  /** One or two `StatusBadge`s beside the title. */
  badge?: ReactNode;
  /** The page is about this person: the head is a card with their initials. */
  person?: { id: number; name: string };
  /** An arrow before the title. The label says where it goes: "Back to the patient". */
  back?: { href: string; label: string };
  /** The menu entry to mark, where the address does not start with it: a bill's type. */
  menu?: BillType;
  /** `Tabs`, on every screen of a section. */
  tabs?: ReactNode;
  /** In a row above the content: a `DateFilter`. */
  filters?: ReactNode;
  /** At the right of the title: the buttons of this screen. */
  actions?: ReactNode;
  /** `form` keeps boxes to type in at a width that is easy to read, 720 px. */
  width?: 'full' | 'form';
  /** Cards, 20 px apart: they need no margins of their own. */
  children: ReactNode;
};

/**
 * Every signed-in screen is one `Page` and nothing around it: the title and its buttons,
 * then tabs, filters and cards. For the server and for client components.
 */
export function Page({
  title,
  subtitle,
  patientName,
  badge,
  person,
  back,
  menu,
  tabs,
  filters,
  actions,
  width = 'full',
  children,
}: Props) {
  const line = patientName ?? subtitle;
  return (
    <main id="content" tabIndex={-1} className="page-body outline-none">
      <FocusOnArrival />
      {menu && <MenuPlace section={menu} />}
      <div
        data-shell="title"
        data-person={person ? true : undefined}
        className={`flex flex-wrap items-start justify-between gap-x-5 gap-y-3.5 ${person ? 'card p-gutter phone:py-4' : ''}`}
      >
        {/* Where less than this is left for the title, the buttons go below it. */}
        <div className="flex min-w-0 flex-1 items-start gap-4 md:basis-80 phone:gap-3">
          {back && (
            <Link
              href={back.href}
              aria-label={back.label}
              title={back.label}
              className="-mx-2.5 grid size-control shrink-0 max-lg:-mt-0.5 place-items-center rounded-md text-quiet hover:bg-line-soft hover:text-ink print:hidden"
            >
              <Icon name="back" size={20} />
            </Link>
          )}
          {person && (
            <Avatar
              {...person}
              size="xl"
              // A very long name needs the room more, or it would break in the middle.
              className={
                /\S{17}/.test(person.name)
                  ? 'phone:hidden'
                  : 'phone:size-10 phone:text-tiny'
              }
            />
          )}
          <div className="min-w-0">
            {/* As high as the buttons, so that the title is at one place on every screen. */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
              <h1 className="min-w-0 wrap-anywhere">{title}</h1>
              {badge}
            </div>
            {line && <div className="text-quiet wrap-anywhere">{line}</div>}
          </div>
        </div>
        {actions && (
          <div
            data-page-actions
            // Not centred: a line that appears below a button would move the row.
            className={`flex max-w-full flex-wrap items-start gap-2.5 max-md:w-full max-md:*:grow print:hidden ${person ? 'lg:pt-2' : ''}`}
          >
            {actions}
          </div>
        )}
      </div>
      {tabs}
      {filters && <div className="min-w-0 print:hidden">{filters}</div>}
      {width === 'form' ? (
        <div className="page-blocks *:max-w-form">{children}</div>
      ) : (
        children
      )}
    </main>
  );
}
