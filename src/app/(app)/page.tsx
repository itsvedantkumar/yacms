import type { Role } from '@/auth/permissions';
import { requireUser } from '@/auth/session';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { FrontDeskHome, LabHome, PharmacyHome } from './desk-homes';
import type { Home } from './home-parts';
import { OwnerHome } from './owner-home';

const HOMES: Record<Role, Home> = {
  owner: OwnerHome,
  front_desk: FrontDeskHome,
  pharmacy: PharmacyHome,
  lab: LabHome,
};

const dayText = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

export default async function HomePage() {
  const actor = await requireUser();
  const RoleHome = HOMES[actor.role];
  return (
    <Page title="Home" subtitle={dayText.format(new Date(istDate()))} flush>
      <RoleHome db={await getDb()} actor={actor} />
    </Page>
  );
}
