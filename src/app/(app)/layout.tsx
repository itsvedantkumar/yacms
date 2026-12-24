import type { ReactNode } from 'react';
import { requireUser } from '@/auth/session';
import { DemoBanner } from '@/components/demo-banner';
import { getDb } from '@/db/client';
import { getClinicName } from '@/services/clinic-name';
import { AppHeader } from './app-header';
import { AppMenu } from './app-menu';
import { headerActions, menuItems } from './nav';

/**
 * The frame of every signed-in screen: menu, demo line and header. The title beside the
 * header and everything below it come from `Page`, which must be the only thing a page
 * renders here.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <div className="shell">
      <a
        href="#content"
        className="fixed -top-20 left-2 z-30 flex h-control items-center rounded-md bg-surface px-4 font-medium text-accent shadow-pop focus:top-2 print:hidden"
      >
        Skip to content
      </a>
      <AppMenu
        clinicName={await getClinicName(await getDb())}
        user={{ name: user.name, role: user.role }}
        items={menuItems(user)}
      />
      <div className="shell-content row-start-1">
        <DemoBanner />
      </div>
      <AppHeader actions={headerActions(user)} />
      {/* Until every screen uses `Page`. Then only {children}, without this box. */}
      <div className="shell-content shell-interim">{children}</div>
    </div>
  );
}
