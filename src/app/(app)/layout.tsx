import type { ReactNode } from 'react';
import { can } from '@/auth/permissions';
import { requireUser } from '@/auth/session';
import { demoLine } from '@/components/demo-banner';
import { MenuPlaceProvider } from '@/components/menu-place';
import { ToastProvider } from '@/components/toast';
import { getDb } from '@/db/client';
import { getClinicName } from '@/services/clinic-name';
import { duesTotal } from '@/services/patient-history';
import { AppHeader } from './app-header';
import { AppMenu } from './app-menu';
import { mainJob, mayOpen, menuGroups } from './nav';

/**
 * The frame of every signed-in screen: the menu, and the header with the patient search.
 * The title and everything below it come from `Page`, which must be the only thing a page
 * renders here.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  const [clinicName, dues] = await Promise.all([
    getClinicName(db),
    can(user, 'dues.read') ? duesTotal(db, user) : null,
  ]);
  const person = { id: user.id, name: user.name, role: user.role };
  return (
    <ToastProvider>
      <div className="shell">
        <a
          href="#content"
          className="fixed -top-20 left-2 z-30 flex h-control items-center rounded-md bg-surface px-4 font-medium text-accent shadow-pop focus:top-2 print:hidden"
        >
          Skip to content
        </a>
        <MenuPlaceProvider>
          <AppMenu
            clinicName={clinicName}
            demoLine={demoLine()}
            user={person}
            groups={menuGroups(user)}
            pending={dues?.count ?? 0}
          />
          <div className="min-w-0">
            <AppHeader
              user={person}
              canSearch={mayOpen(user, '/patients')}
              canRegister={mayOpen(user, '/patients/new')}
              job={mainJob(user)}
            />
            {children}
          </div>
        </MenuPlaceProvider>
      </div>
    </ToastProvider>
  );
}
