import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { type Column, DataTable } from '@/components/data-table';
import { formatDateTime, ROLE_LABELS } from '@/components/format';
import { Page } from '@/components/page';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { listUsers } from '@/services/users';
import { SettingsTabs } from '../settings-tabs';
import { AddStaffButton } from './add-staff-button';
import { StaffMember } from './staff-member';

export const metadata: Metadata = { title: 'Staff logins' };

type User = Awaited<ReturnType<typeof listUsers>>[number];

export default async function StaffPage() {
  const actor = await requirePermission('user.manage');
  const users = await listUsers(await getDb(), actor);
  const columns: Column<User>[] = [
    {
      header: 'Name',
      cell: (user) =>
        user.id === actor.id ? `${user.fullName} (you)` : <StaffMember user={user} />,
    },
    { header: 'Username', cell: ({ username }) => username },
    {
      header: 'Works as',
      cell: ({ role }) => (
        <span className="inline-block whitespace-nowrap first-letter:uppercase">
          {ROLE_LABELS[role]}
        </span>
      ),
    },
    { header: 'Last signed in', cell: (user) => <LastSignIn user={user} /> },
  ];
  return (
    <Page title="Staff logins" tabs={<SettingsTabs />} actions={<AddStaffButton />}>
      <DataTable
        caption="Staff logins"
        columns={columns}
        rows={users}
        rowKey={({ id }) => id}
        // Whoever reads this list is on it.
        empty={null}
      />
      <p className="text-small text-quiet">
        One login for each person, because every bill shows who made it.
      </p>
    </Page>
  );
}

function LastSignIn({ user }: { user: User }) {
  if (!user.isActive) return <StatusBadge tone="quiet">No access</StatusBadge>;
  return (
    <>
      <span className="whitespace-nowrap">
        {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Not yet'}
      </span>
      {user.mustChangePassword && (
        <span className="block text-small text-quiet">Has a temporary password</span>
      )}
    </>
  );
}
