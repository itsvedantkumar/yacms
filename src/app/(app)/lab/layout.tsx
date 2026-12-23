import type { ReactNode } from 'react';
import { can } from '@/auth/permissions';
import { requireUser } from '@/auth/session';
import { SectionLinks } from '@/components/section-links';

export default async function LabLayout({ children }: { children: ReactNode }) {
  const actor = await requireUser();
  return (
    <>
      {/* The front desk sees only the bills, which needs no tabs. */}
      {can(actor, 'lab.status') && (
        <SectionLinks
          label="Lab"
          links={[
            { href: '/lab', label: 'Samples and reports' },
            { href: '/lab/bills', label: 'Lab bills' },
          ]}
        />
      )}
      {children}
    </>
  );
}
