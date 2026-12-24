import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { getSettings } from '@/services/settings';
import { SettingsTabs } from '../settings-tabs';
import { ClinicForm } from './clinic-form';

export const metadata: Metadata = { title: 'Clinic details' };

export default async function ClinicPage() {
  const actor = await requirePermission('settings.manage');
  const settings = await getSettings(await getDb(), actor);
  return (
    <Page
      title="Clinic details"
      subtitle="Printed on every bill and receipt"
      tabs={<SettingsTabs />}
      width="form"
    >
      <ClinicForm settings={settings} />
    </Page>
  );
}
