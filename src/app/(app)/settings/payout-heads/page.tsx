import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { listPayoutHeads } from '@/services/payouts';
import { SettingsTabs } from '../settings-tabs';
import { HeadList } from './head-list';

export const metadata: Metadata = { title: 'Payout heads' };

export default async function PayoutHeadsPage() {
  const actor = await requirePermission('settings.manage');
  const heads = await listPayoutHeads(await getDb(), actor);
  return (
    <Page title="Payout heads" tabs={<SettingsTabs />}>
      <HeadList heads={heads} />
    </Page>
  );
}
