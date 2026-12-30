import { MenuBrand, MenuList, UserName } from '@/app/(app)/app-menu';
import { menuGroups } from '@/app/(app)/nav';
import type { Actor } from '@/auth/permissions';
import { Avatar } from '@/components/avatar';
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
        code="AppMenu, MenuList"
        use="On the left of every screen. On a phone or tablet it opens with the Menu button. The number counts the bills with money still to come."
      >
        <ul className="grid gap-x-4 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
          {PEOPLE.map(({ actor, title, current }) => (
            <li key={title} className="flex min-w-0 flex-col">
              <p className="mb-2 text-small text-quiet">{title}</p>
              <div
                inert
                className="flex w-full max-w-menu flex-1 flex-col rounded-card border border-line bg-surface px-3.5 pb-4"
              >
                <div className="flex h-header items-center px-2">
                  <MenuBrand clinicName={clinicConfig.clinicName} demoLine={null} />
                </div>
                <MenuList groups={menuGroups(actor)} pending={4} current={current} />
              </div>
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen
        name="Who is signed in"
        code="AppHeader, UserName"
        use="At the top right of every screen, across from the patient search."
      >
        <ul className="grid gap-4 card p-gutter sm:grid-cols-2">
          {PEOPLE.map(({ actor, title }) => (
            <li key={title} className="flex min-w-0 items-center gap-3">
              <Avatar {...actor} size="lg" />
              <UserName user={actor} />
            </li>
          ))}
        </ul>
      </Specimen>
    </>
  );
}
