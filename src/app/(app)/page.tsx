import type { Metadata } from 'next';
import type { Role } from '@/auth/permissions';
import { requireUser } from '@/auth/session';
import { getDb } from '@/db/client';
import { LabHome, PharmacyHome } from './desk-homes';
import { DoctorHome } from './doctor-home';
import { FrontDeskHome } from './front-desk-home';
import type { Home } from './home-parts';
import { OwnerHome } from './owner-home';
import { RefreshOnReturn } from './refresh-on-return';

export const metadata: Metadata = { title: 'Home' };

const HOMES: Record<Role, Home> = {
  owner: OwnerHome,
  front_desk: FrontDeskHome,
  pharmacy: PharmacyHome,
  lab: LabHome,
  doctor: DoctorHome,
};

export default async function HomePage() {
  const actor = await requireUser();
  const RoleHome = HOMES[actor.role];
  return (
    <>
      <RefreshOnReturn />
      <RoleHome db={await getDb()} actor={actor} />
    </>
  );
}
