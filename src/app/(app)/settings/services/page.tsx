import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { PageHeader } from '@/components/page-header';
import { getDb } from '@/db/client';
import { listServices } from '@/services/catalog';
import { getSettings } from '@/services/settings';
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
    <>
      <PageHeader
        title="Price lists"
        subtitle="The price is what the patient pays. A new price counts from the next bill."
      />
      <nav aria-label="Price list" className="mb-4 grid max-w-2xl grid-cols-3 gap-2">
        {LISTS.map((list) => (
          <Link
            key={list.dept}
            href={`/settings/services?dept=${list.dept}`}
            aria-current={list.dept === dept ? 'page' : undefined}
            className="flex min-h-12 items-center justify-center rounded-lg border border-edge bg-white px-2 text-center font-semibold hover:border-accent aria-[current]:border-accent aria-[current]:bg-tint aria-[current]:text-accent"
          >
            {list.label}
          </Link>
        ))}
      </nav>
      <PriceList
        key={dept}
        dept={dept}
        services={services}
        hasGst={Boolean(clinicGstin)}
      />
    </>
  );
}
