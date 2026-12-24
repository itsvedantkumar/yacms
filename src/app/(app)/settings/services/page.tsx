import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { listServices } from '@/services/catalog';
import { getSettings } from '@/services/settings';
import { SettingsTabs } from '../settings-tabs';
import { PriceList } from './price-list';

export const metadata: Metadata = { title: 'Price lists' };

type Props = { searchParams: Promise<{ dept?: string | string[] }> };

const LISTS = [
  { dept: 'opd', label: 'OPD' },
  { dept: 'ipd', label: 'IPD' },
  { dept: 'lab', label: 'Lab tests' },
] as const;

export default async function PriceListsPage({ searchParams }: Props) {
  const actor = await requirePermission('settings.manage');
  const asked = (await searchParams).dept;
  const { dept } = LISTS.find((list) => list.dept === asked) ?? LISTS[0];
  const db = await getDb();
  const services = await listServices(db, actor, dept);
  const { clinicGstin } = await getSettings(db, actor);
  return (
    <Page
      title="Price lists"
      tabs={<SettingsTabs />}
      filters={
        <nav aria-label="Price list" className="flex gap-1">
          {LISTS.map((list) => (
            <LinkButton
              key={list.dept}
              href={`/settings/services?dept=${list.dept}`}
              variant="quiet"
              aria-current={list.dept === dept ? 'page' : undefined}
              className="aria-[current]:bg-tint"
            >
              {list.label}
            </LinkButton>
          ))}
        </nav>
      }
      width="form"
    >
      <PriceList
        key={dept}
        dept={dept}
        services={services}
        hasGst={Boolean(clinicGstin)}
      />
    </Page>
  );
}
