import Link from 'next/link';
import type { ReactNode } from 'react';
import type { BillType } from '@/services/bills/insert';
import { FocusOnArrival } from './focus-on-arrival';
import { Icon } from './icon';
import { MenuPlace } from './menu-place';

type Props = {
  /**
   * The screen's one job, such as "New visit", or the name of its menu entry: "OPD".
   * Cut off where the header begins, but never on a phone.
   */
  title: string;
  /** A few quiet words beside the title: the day, or a patient ID. Sentences go below. */
  subtitle?: ReactNode;
  /** Whose paper or form it is, in place of the subtitle: cut off, but never left out. */
  patientName?: string;
  /** One or two `StatusBadge`s beside the title. */
  badge?: ReactNode;
  /** An arrow before the title. The label says where it goes: "Back to the patient". */
  back?: { href: string; label: string };
  /** The menu entry to mark, where the address does not start with it: a bill's type. */
  menu?: BillType;
  /** `Tabs`, on every screen of a section. */
  tabs?: ReactNode;
  /** Left in the row above the content: a `DateFilter`. */
  filters?: ReactNode;
  /** Right in that row: the buttons of this screen. Those of the clinic are above it. */
  actions?: ReactNode;
  /** `form` keeps boxes to type in at a width that is easy to read, 720 px. */
  width?: 'full' | 'form';
  /**
   * The content goes to the edges, for a `StatStrip`, a `Split`, or one above the other.
   * Otherwise it has a margin, which a `DataTable` leaves by itself, and its blocks are
   * 20 px apart: they need no margins of their own.
   */
  flush?: boolean;
  children: ReactNode;
};

/**
 * Every signed-in screen is one `Page` and nothing around it: the title stands in the
 * same row as the header of the layout, on a phone below it. For the server and for
 * client components.
 */
export function Page({
  title,
  subtitle,
  patientName,
  badge,
  back,
  menu,
  tabs,
  filters,
  actions,
  width = 'full',
  flush = false,
  children,
}: Props) {
  return (
    <main id="content" tabIndex={-1} className="shell-content shell-page outline-none">
      <FocusOnArrival />
      {menu && <MenuPlace section={menu} />}
      <div
        data-shell="title"
        className="flex md:z-10 md:shell-bar md:gap-3 md:pr-gutter md:pl-2 lg:pl-gutter print:p-0 phone:shell-band phone:px-gutter"
      >
        {back && (
          <Link
            href={back.href}
            aria-label={back.label}
            title={back.label}
            className="-ml-3 grid size-control shrink-0 place-items-center rounded-md -outline-offset-2 hover:bg-page md:-mr-2 md:-ml-2.5 print:hidden"
          >
            <Icon name="back" size={20} />
          </Link>
        )}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 md:contents print:flex phone:py-2.5">
          <h1
            title={title}
            className={`min-w-0 wrap-break-word md:truncate ${patientName ? 'md:shrink-0' : ''}`}
          >
            {title}
          </h1>
          {badge}
          {patientName && (
            <p
              title={patientName}
              className="min-w-0 wrap-anywhere text-quiet max-md:text-small md:truncate"
            >
              {patientName}
            </p>
          )}
          {subtitle && (
            // On a laptop it shows in full or not at all: text that does not fit goes to
            // a second line, which is cut off.
            <p className="min-w-0 text-quiet max-md:text-small md:flex md:h-lh md:flex-1 md:flex-wrap md:overflow-hidden md:whitespace-nowrap md:before:h-full">
              <span>{subtitle}</span>
            </p>
          )}
        </div>
      </div>
      <div className="page-body">
        {tabs && <div className="px-gutter">{tabs}</div>}
        {(filters || actions) && (
          // The buttons stand level with the boxes below their labels, else with the first
          // line: what a button says below itself moves nothing beside it.
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-gutter py-3 has-[label]:items-end print:hidden">
            {filters && <div className="min-w-0 max-md:w-full">{filters}</div>}
            {actions && (
              <div className="flex flex-wrap gap-2 max-md:w-full max-md:*:grow md:ml-auto">
                {actions}
              </div>
            )}
          </div>
        )}
        {flush ? (
          <div className="flex flex-1 flex-col print:block">{children}</div>
        ) : (
          <div className={`page-blocks ${width === 'form' ? '*:max-w-form' : ''}`}>
            {children}
          </div>
        )}
      </div>
    </main>
  );
}
