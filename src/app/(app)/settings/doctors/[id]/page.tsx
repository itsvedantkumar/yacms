import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { Split } from '@/components/split';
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
      badge={!doctor.isActive && <StatusBadge tone="quiet">Off the list</StatusBadge>}
      back={{ href: '/settings/doctors', label: 'Back to Doctors' }}
      tabs={<SettingsTabs />}
      actions={
        doctor.isActive ? (
          <ConfirmDialog
            trigger="Take off the list"
            title={`Take ${doctor.name} off the list?`}
            confirmLabel="Take off the list"
            action={changeDoctorActive}
            input={{ doctorId, isActive: false }}
          >
            <p>
              Nobody can book this doctor any more. Old bills and reports stay, and you
              can put the doctor back at any time.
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
            Put back on the list
          </ActionButton>
        )
      }
      flush
    >
      <Split
        mode="stack"
        pane={
          <Panel title="Details and fees">
            <DoctorForm doctor={details} />
          </Panel>
        }
      >
        <SittingsPanel doctorId={doctorId} sittings={sittings} />
      </Split>
    </Page>
  );
}
