import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { PersonCell } from '@/components/avatar';
import { type Column, DataTable } from '@/components/data-table';
import { formatDateTime, ROLE_LABELS } from '@/components/format';
import { Page } from '@/components/page';
import { Split } from '@/components/split';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { appUrl } from '@/domain/app-url';
import { getClinicName } from '@/services/clinic-name';
import { listDoctors } from '@/services/doctors';
import { listUsers } from '@/services/users';
import { SettingsTabs } from '../settings-tabs';
import { AddStaffButton } from './add-staff-button';
import { StaffBilling } from './staff-billing';
import { StaffMember } from './staff-member';

export const metadata: Metadata = { title: 'Staff logins' };

type User = Awaited<ReturnType<typeof listUsers>>[number];

export default async function StaffPage() {
  const actor = await requirePermission('user.manage');
  const db = await getDb();
  const users = await listUsers(db, actor);
  const doctors = await listDoctors(db, actor);
  const clinic = { name: await getClinicName(db), signInUrl: `${appUrl()}/login` };
  const taken = new Set(users.map(({ doctorId }) => doctorId));
  const freeDoctors = doctors.filter(({ id, isActive }) => isActive && !taken.has(id));
  const columns: Column<User>[] = [
    {
      header: 'Name',
      cell: (user) => (
        <PersonCell id={user.id} name={user.fullName}>
          <StaffMember
            user={user}
            isSelf={user.id === actor.id}
            doctors={doctors.filter(
              (doctor) => doctor.id === user.doctorId || freeDoctors.includes(doctor)
            )}
            clinic={clinic}
          />
          <Access user={user} />
        </PersonCell>
      ),
    },
    { header: 'Username', cell: ({ username }) => username },
    {
      header: 'Works as',
      cell: ({ role, doctorId }) => {
        const doctor = doctors.find(({ id }) => id === doctorId);
        return (
          <>
            {role !== 'doctor' && (
              <span className="inline-block whitespace-nowrap first-letter:uppercase">
                {ROLE_LABELS[role]}
              </span>
            )}
            {doctor && <span className="block">Doctor: {doctor.name}</span>}
            {role === 'doctor' && !doctor && 'Doctor: not chosen'}
          </>
        );
      },
    },
    {
      header: 'Last signed in',
      cell: ({ lastLoginAt }) => (
        <span className="whitespace-nowrap">
          {lastLoginAt ? formatDateTime(lastLoginAt) : 'Never'}
        </span>
      ),
    },
  ];
  return (
    <Page
      title="Staff logins"
      tabs={<SettingsTabs />}
      actions={<AddStaffButton doctors={freeDoctors} clinic={clinic} />}
    >
      <Split
        mode="aside"
        pane={<StaffBilling isOwnerOnly={actor.staffBilling === false} />}
      >
        <DataTable
          caption="Staff logins"
          title="Staff"
          note="One login for each person: every bill shows who made it"
          columns={columns}
          rows={users}
          rowKey={({ id }) => id}
          opensDialog={() => true}
          // Whoever reads this list is on it.
          empty={null}
        />
      </Split>
    </Page>
  );
}

/** Only what is unusual about this login. */
function Access({ user: { isActive, mustChangePassword } }: { user: User }) {
  if (isActive && !mustChangePassword) return null;
  return (
    <span className="block">
      <StatusBadge tone={isActive ? 'warn' : 'quiet'}>
        {isActive ? 'Temporary password' : 'No access'}
      </StatusBadge>
    </span>
  );
}
