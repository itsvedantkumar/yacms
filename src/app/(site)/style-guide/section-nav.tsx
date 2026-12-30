'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { type Section, SECTIONS } from './manifest';

const GROUPS = [...new Set(SECTIONS.map(({ group }) => group))];

/** The list of sections: beside the page on a laptop, behind a button on anything smaller. */
export function SectionNav() {
  const current = useSectionOnScreen();
  const listId = useId();
  const popover = useRef<HTMLElement>(null);
  return (
    <>
      <nav aria-label="Sections" className="px-5 pb-6 max-lg:hidden">
        <SectionList current={current} />
      </nav>
      <button
        type="button"
        popoverTarget={listId}
        className="flex h-control min-w-0 items-center gap-2 rounded-md px-2 text-control font-medium lg:hidden"
      >
        <Icon name="menu" />
        <span className="truncate">
          {SECTIONS.find(({ id }) => id === current)?.title ?? 'Sections'}
        </span>
      </button>
      <nav
        ref={popover}
        id={listId}
        popover="auto"
        aria-label="All sections"
        onClick={() => popover.current!.hidePopover()}
        className="top-header bottom-auto max-h-4/5 w-full overflow-y-auto overscroll-contain border-b border-line bg-surface px-gutter pb-6 text-ink shadow-pop lg:hidden"
      >
        <SectionList current={current} />
      </nav>
    </>
  );
}

function SectionList({ current }: { current: Section['id'] | null }) {
  return (
    <div className="max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 md:max-lg:grid-cols-3">
      {GROUPS.map((group) => (
        // On a phone the longest list stands beside the two others.
        <div key={group} className="max-md:nth-2:row-span-2">
          <p className="mt-5 mb-1 text-small text-quiet">{group}</p>
          <ul>
            {SECTIONS.filter((section) => section.group === group).map(
              ({ id, title }) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    aria-current={id === current ? 'true' : undefined}
                    className="-mx-2 flex items-center rounded-sm px-2 py-0.5 text-text hover:text-ink aria-[current]:bg-tint aria-[current]:font-medium aria-[current]:text-accent-dark max-lg:min-h-control"
                  >
                    {title}
                  </a>
                </li>
              )
            )}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The section at the top of the window. */
function useSectionOnScreen() {
  const [current, setCurrent] = useState<Section['id'] | null>(null);
  useEffect(() => {
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) visible.add(target.id);
          else visible.delete(target.id);
        }
        const first = SECTIONS.find(({ id }) => visible.has(id));
        setCurrent(first?.id ?? null);
      },
      // Only the upper part counts, below the bar that a phone has there.
      { rootMargin: '-64px 0px -65% 0px' }
    );
    for (const { id } of SECTIONS) observer.observe(document.getElementById(id)!);
    return () => observer.disconnect();
  }, []);
  return current;
}
