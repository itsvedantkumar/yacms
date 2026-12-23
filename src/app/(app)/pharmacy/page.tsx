import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { countUnits, formatExpiry } from '@/domain/stock';
import {
  type ExpiringBatch,
  expiringSoon,
  lowStock,
  type MedicineStock,
} from '@/services/stock';
import { PharmacyLinks } from './pharmacy-links';

export const metadata: Metadata = { title: 'Stock alerts' };

export default async function PharmacyPage() {
  const actor = await requirePermission('stock.manage');
  const db = await getDb();
  const [low, expiring] = await Promise.all([
    lowStock(db, actor),
    expiringSoon(db, actor),
  ]);
  return (
    <>
      <PharmacyLinks actor={actor} />
      <PageHeader title="Stock alerts">
        <LinkButton href="/pharmacy/stock-in">Stock in</LinkButton>
        <LinkButton href="/pharmacy/sale/new" variant="primary">
          New sale
        </LinkButton>
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-5">
        <LowStock rows={low} />
        <Expiring rows={expiring} />
      </div>
    </>
  );
}

function LowStock({ rows }: { rows: MedicineStock[] }) {
  return (
    <section className="min-w-0">
      <h2 className="mb-3">Low stock</h2>
      <DataTable
        caption="Medicines running low"
        rows={rows}
        rowKey={(row) => row.id}
        empty={
          <EmptyState title="Nothing is running low">
            Medicines appear here when their stock falls to the warning level.
          </EmptyState>
        }
        columns={[
          {
            header: 'Medicine',
            cell: (row) => <MedicineLink id={row.id} name={row.name} />,
          },
          {
            header: 'In stock',
            isNumber: true,
            cell: (row) =>
              row.inStock > 0 ? (
                countUnits(row.inStock, row.unit)
              ) : (
                <StatusBadge tone="bad">Out of stock</StatusBadge>
              ),
          },
          { header: 'Low stock at', isNumber: true, cell: (row) => row.reorderLevel },
        ]}
      />
    </section>
  );
}

function Expiring({ rows }: { rows: ExpiringBatch[] }) {
  return (
    <section className="min-w-0">
      <h2 className="mb-3">Expiring soon</h2>
      <DataTable
        caption="Batches that expire within 90 days or have expired"
        rows={rows}
        rowKey={(row) => row.id}
        empty={
          <EmptyState title="Nothing expires soon">
            Batches appear here 90 days before they expire.
          </EmptyState>
        }
        columns={[
          {
            header: 'Medicine',
            cell: (row) => (
              <>
                <MedicineLink id={row.medicineId} name={row.medicineName} />
                <div className="text-small font-normal text-quiet">
                  Batch {row.batchNo}
                </div>
              </>
            ),
          },
          {
            header: 'Expiry',
            cell: (row) => (
              <span className="flex flex-wrap items-center gap-x-2 tabular-nums max-md:justify-end">
                {formatExpiry(row.expiry)}
                {row.isExpired && <StatusBadge tone="bad">Expired</StatusBadge>}
              </span>
            ),
          },
          {
            header: 'In stock',
            isNumber: true,
            cell: (row) => countUnits(row.qtyOnHand, row.unit),
          },
        ]}
      />
    </section>
  );
}

function MedicineLink({ id, name }: { id: number; name: string }) {
  return (
    <Link href={`/pharmacy/medicines/${id}`} className={linkClass}>
      {name}
    </Link>
  );
}
