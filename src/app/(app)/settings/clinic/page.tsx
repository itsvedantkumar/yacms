import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { PageHeader } from '@/components/page-header';
import { getDb } from '@/db/client';
import { getSettings } from '@/services/settings';
import { ClinicForm } from './clinic-form';

export const metadata: Metadata = { title: 'Clinic details' };

export default async function ClinicPage() {
  const actor = await requirePermission('settings.manage');
  const settings = await getSettings(await getDb(), actor);
  return (
    <>
      <PageHeader title="Clinic details" subtitle="Printed on every bill and receipt." />
      <ClinicForm settings={settings} />
    </>
  );
}
