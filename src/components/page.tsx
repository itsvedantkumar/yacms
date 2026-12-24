import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from './icon';

type Props = {
  /** The screen's one job, such as "New OPD visit". Cut off where the header begins. */
  title: string;
  /** A few quiet words beside the title: the day, or a patient ID. Sentences go below. */
  subtitle?: ReactNode;
  /** One or two `StatusBadge`s beside the title. */
  badge?: ReactNode;
  /** An arrow before the title. The label says where it goes: "Back to the patient". */
  back?: { href: string; label: string };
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
 * same row as the header of the layout. For the server and for client components.
 */
export function Page({
  title,
  subtitle,
  badge,
  back,
  tabs,
  filters,
  actions,
  width = 'full',
  flush = false,
  children,
}: Props) {
  const heading = (
    <h1
      title={title}
      className={`min-w-0 wrap-break-word md:truncate ${back ? '' : 'max-md:line-clamp-2 max-md:leading-5'}`}
    >
      {title}
    </h1>
  );
  return (
    <main id="content" tabIndex={-1} className="shell-content shell-page outline-none">
      {/* The title cell is the outer box; on a phone the inner one, and what stands beside
          the title gets a row of its own below. So does a title with an arrow before it:
          the names of people and medicines are too long for the cell. */}
      <div
        data-shell="title"
        className="z-10 max-md:contents md:shell-bar md:gap-3 md:pr-gutter md:pl-2 lg:pl-gutter print:p-0"
      >
        <div data-shell="title" className="z-10 max-md:shell-bar max-md:pr-1 md:contents">
          {back && (
            <Link
              href={back.href}
              aria-label={back.label}
              title={back.label}
              className="md:-ml-2.5 grid size-control shrink-0 place-items-center rounded-md -outline-offset-2 hover:bg-page max-md:-mr-1.5 max-md:-ml-1 md:-mr-2 print:hidden"
            >
              <Icon name="back" size={20} />
            </Link>
          )}
          {!back && heading}
        </div>
        {(back || badge || subtitle) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-page px-gutter py-2 max-md:shell-facts md:contents print:flex print:border-0 print:p-0">
            {back && heading}
            {badge}
            {subtitle && (
              // On a laptop it shows in full or not at all: text that does not fit goes to
              // a second line, which is cut off.
              <p className="min-w-0 text-quiet max-md:text-small md:flex md:h-lh md:flex-1 md:flex-wrap md:overflow-hidden md:whitespace-nowrap md:before:h-full">
                <span>{subtitle}</span>
              </p>
            )}
          </div>
        )}
      </div>
      <div className="page-body">
        {tabs && <div className="px-gutter">{tabs}</div>}
        {(filters || actions) && (
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-gutter py-3 print:hidden">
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
