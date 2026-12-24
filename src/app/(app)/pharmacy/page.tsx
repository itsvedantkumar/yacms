import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { Page } from '@/components/page';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { countUnits, formatExpiry } from '@/domain/stock';
import {
  type ExpiringBatch,
  expiringSoon,
  lowStock,
  type MedicineStock,
} from '@/services/stock';
import { PharmacyLinks, saleButton } from './pharmacy-links';

export const metadata: Metadata = { title: 'Pharmacy' };

export default async function PharmacyPage() {
  const actor = await requirePermission('stock.manage');
  const db = await getDb();
  const [low, expiring] = await Promise.all([
    lowStock(db, actor),
    expiringSoon(db, actor),
  ]);
  return (
    <Page
      title="Pharmacy"
      tabs={<PharmacyLinks actor={actor} />}
      actions={
        <>
          {saleButton(actor)}
          <LinkButton href="/pharmacy/stock-in" icon="add">
            Add stock
          </LinkButton>
        </>
      }
      flush
    >
      <div className="grid flex-1 content-start @5xl/main:grid-cols-2 @5xl/main:content-stretch">
        <LowStock rows={low} />
        <Expiring rows={expiring} />
      </div>
    </Page>
  );
}

function LowStock({ rows }: { rows: MedicineStock[] }) {
  return (
    <section className="min-w-0 page-blocks">
      <h2 className="mb-3">Running low</h2>
      <DataTable
        caption="Medicines running low"
        rows={rows}
        rowKey={(row) => row.id}
        rowHref={(row) => `/pharmacy/medicines/${row.id}`}
        empty={
          <EmptyState title="Nothing is running low">
            Medicines appear here when their stock falls to the warning level.
          </EmptyState>
        }
        columns={[
          { header: 'Medicine', cell: (row) => row.name },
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
          {
            header: 'Running low at',
            isNumber: true,
            className: 'whitespace-nowrap',
            cell: (row) => row.reorderLevel,
          },
        ]}
      />
    </section>
  );
}

function Expiring({ rows }: { rows: ExpiringBatch[] }) {
  return (
    <section className="min-w-0 page-blocks border-line @max-5xl/main:pt-0 @5xl/main:border-l">
      <h2 className="mb-3">Expired or expiring soon</h2>
      <DataTable
        caption="Batches that expire within 90 days or have expired"
        rows={rows}
        rowKey={(row) => row.id}
        rowHref={(row) => `/pharmacy/medicines/${row.medicineId}`}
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
                {row.medicineName}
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
