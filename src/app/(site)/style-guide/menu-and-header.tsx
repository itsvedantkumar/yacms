import { HeaderTools } from '@/app/(app)/app-header';
import { MenuPanel } from '@/app/(app)/app-menu';
import { headerActions, menuItems } from '@/app/(app)/nav';
import type { Actor } from '@/auth/permissions';
import { clinicConfig } from '../../../../clinic.config';
import { Specimen } from './specimen';

const PEOPLE: { actor: Actor; title: string; current: string }[] = [
  {
    actor: { id: 1, role: 'owner', name: 'Omkar Example' },
    title: 'Owner',
    current: '/reports',
  },
  {
    actor: { id: 2, role: 'front_desk', name: 'Meera Specimen' },
    title: 'Front desk',
    current: '/opd',
  },
  {
    actor: { id: 3, role: 'pharmacy', name: 'Farhan Placeholder' },
    title: 'Pharmacy',
    current: '/pharmacy',
  },
  {
    actor: { id: 4, role: 'lab', name: 'Lakshmi Venkatanarasimharaju Testcase' },
    title: 'Lab',
    current: '/lab',
  },
];

export function MenuAndHeader() {
  return (
    <>
      <Specimen
        name="Menu"
        code="AppMenu, MenuPanel"
        use="On the left of every screen. On a phone or tablet it opens with the Menu button."
      >
        <ul className="grid gap-x-4 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
          {PEOPLE.map(({ actor, title, current }) => (
            <li key={title} className="flex min-w-0 flex-col">
              <p className="mb-2 text-small text-quiet">{title}</p>
              <div
                inert
                className="grid w-full max-w-menu flex-1 grid-cols-1 overflow-hidden rounded-lg"
              >
                <MenuPanel
                  clinicName={clinicConfig.clinicName}
                  user={actor}
                  items={menuItems(actor)}
                  current={current}
                />
              </div>
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen
        name="Header"
        code="AppHeader, HeaderTools"
        use="At the top right of every screen: the search, and the two things this person does most. The main button turns white by itself where the page has a blue one of its own."
      >
        <ul className="overflow-hidden rounded-lg border border-line">
          {PEOPLE.map(({ actor, title }) => (
            <li
              key={title}
              className="flex h-header items-center justify-between gap-3 px-gutter not-first:border-t not-first:border-line"
            >
              <span className="text-small text-quiet">{title}</span>
              <div inert>
                <HeaderTools actions={headerActions(actor)} />
              </div>
            </li>
          ))}
          {/* This page has blue buttons of its own, so in a header they are white. */}
          <li className="flex h-header items-center justify-between gap-3 border-t border-line px-gutter">
            <span className="text-small text-quiet">
              Beside a page with a blue button of its own
            </span>
            <div inert data-shell="header">
              <HeaderTools actions={headerActions(PEOPLE[0]!.actor)} />
            </div>
          </li>
        </ul>
      </Specimen>
    </>
  );
}
