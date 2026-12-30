import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { Page } from '@/components/page';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { countUnits } from '@/domain/stock';
import {
  type ExpiringBatch,
  expiringSoon,
  lowStock,
  type MedicineStock,
} from '@/services/stock';
import { ExpiryCell } from './batch-cells';
import { PharmacyButtons, PharmacyLinks } from './pharmacy-links';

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
      actions={<PharmacyButtons actor={actor} />}
    >
      <div className="grid gap-gap beside:grid-cols-2 beside:items-start">
        <LowStock rows={low} />
        <Expiring rows={expiring} />
      </div>
    </Page>
  );
}

function LowStock({ rows }: { rows: MedicineStock[] }) {
  return (
    <div className="min-w-0">
      <DataTable
        title="Running low"
        note={rows.length > 0 && countUnits(rows.length, 'medicine')}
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
    </div>
  );
}

function Expiring({ rows }: { rows: ExpiringBatch[] }) {
  return (
    <div className="min-w-0">
      <DataTable
        title="Expired or expiring soon"
        note="Within 90 days"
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
            cell: (row) => <ExpiryCell expiry={row.expiry} isExpired={row.isExpired} />,
          },
          {
            header: 'In stock',
            isNumber: true,
            cell: (row) => countUnits(row.qtyOnHand, row.unit),
          },
        ]}
      />
    </div>
  );
}
