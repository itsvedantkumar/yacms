import type { ReactNode } from 'react';
import { requireUser } from '@/auth/session';
import { DemoBanner } from '@/components/demo-banner';
import { ROLE_LABELS } from '@/components/format';
import { getDb } from '@/db/client';
import { getClinicName } from '@/services/clinic-name';
import { menuLinks } from './nav';
import { TopBar } from './top-bar';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <DemoBanner />
      <TopBar
        clinicName={await getClinicName(await getDb())}
        name={user.name}
        roleLabel={ROLE_LABELS[user.role]}
        links={menuLinks(user)}
      />
      <main className="mx-auto max-w-[1280px] px-4 py-4 md:px-8 md:py-5 print:max-w-none print:p-0">
        {children}
      </main>
    </>
  );
}
