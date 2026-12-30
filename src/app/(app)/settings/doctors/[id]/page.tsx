import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { getDoctor } from '@/services/doctors';
import { ActionButton } from '../../action-button';
import { SettingsTabs } from '../../settings-tabs';
import { changeDoctorActive } from '../actions';
import { DoctorForm } from '../doctor-form';
import { SittingsPanel } from './sittings-panel';

export const metadata: Metadata = { title: 'Doctor' };

type Props = { params: Promise<{ id: string }> };

export default async function DoctorPage({ params }: Props) {
  const actor = await requirePermission('settings.manage');
  const doctorId = idParam((await params).id);
  const doctor = await orNotFound(getDoctor(await getDb(), actor, doctorId));
  const { sittings, ...details } = doctor;
  const visits = sittings.reduce((sum, sitting) => sum + sitting.upcomingVisits, 0);
  return (
    <Page
      title={doctor.name}
      subtitle={doctor.speciality}
      badge={!doctor.isActive && <StatusBadge tone="quiet">Removed</StatusBadge>}
      back={{ href: '/settings/doctors', label: 'Back to Doctors' }}
      tabs={<SettingsTabs />}
      width="form"
    >
      <SittingsPanel doctorId={doctorId} sittings={sittings} />
      <DoctorForm doctor={details} />
      <Panel className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="min-w-0 flex-1 basis-64 text-quiet">
          {doctor.isActive
            ? 'Nobody can book a removed doctor. Old bills and reports keep the name.'
            : 'This doctor is removed, and nobody can book a visit. Old bills and reports keep the name.'}
        </p>
        {doctor.isActive ? (
          <ConfirmDialog
            trigger="Remove doctor"
            title={`Remove ${doctor.name}?`}
            confirmLabel="Remove doctor"
            action={changeDoctorActive}
            input={{ doctorId, isActive: false }}
          >
            <p>
              Nobody can book this doctor any more. Old bills and reports keep the name,
              and you can put the doctor back at any time.
            </p>
            {visits > 0 && (
              <p>
                {visits === 1 ? '1 visit is' : `${visits} visits are`} already booked and
                will stay on the OPD list.
              </p>
            )}
          </ConfirmDialog>
        ) : (
          <ActionButton action={changeDoctorActive} input={{ doctorId, isActive: true }}>
            Put doctor back
          </ActionButton>
        )}
      </Panel>
    </Page>
  );
}
