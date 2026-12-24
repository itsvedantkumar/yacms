import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { type Column, DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { countUnits, formatExpiry } from '@/domain/stock';
import { getMedicine, type MedicineBatch } from '@/services/stock';
import { PharmacyLinks } from '../../pharmacy-links';
import { MedicineButton } from '../medicine-button';
import { CorrectStockButton } from './correct-stock-button';

export const metadata: Metadata = { title: 'Medicine' };

type Props = { params: Promise<{ id: string }> };

export default async function MedicinePage({ params }: Props) {
  const actor = await requirePermission('stock.manage');
  const id = idParam((await params).id);
  const { medicine, batches } = await orNotFound(getMedicine(await getDb(), actor, id));
  const today = istDate();
  const isExpired = (batch: MedicineBatch) => batch.expiry < today;
  const present = batches.filter((batch) => batch.qtyOnHand > 0);
  const usedUp = batches.filter((batch) => batch.qtyOnHand === 0);
  const sellable = present
    .filter((batch) => !isExpired(batch))
    .reduce((total, batch) => total + batch.qtyOnHand, 0);
  const { unit } = medicine;

  const columns: Column<MedicineBatch>[] = [
    { header: 'Batch', cell: (batch) => batch.batchNo },
    {
      header: 'Expiry',
      cell: (batch) => (
        <span className="flex flex-wrap items-center gap-x-2 tabular-nums max-md:justify-end">
          {formatExpiry(batch.expiry)}
          {isExpired(batch) && <StatusBadge tone="bad">Expired</StatusBadge>}
        </span>
      ),
    },
    {
      header: 'Pack',
      cell: (batch) =>
        `${formatINR(batch.packMrpPaise)} for ${countUnits(batch.packSize, unit)}`,
    },
    {
      header: 'Received',
      cell: (batch) => (
        <>
          {formatDay(batch.receivedOn)}
          <div className="text-small text-quiet">{batch.supplier}</div>
        </>
      ),
    },
    {
      header: 'In stock',
      isNumber: true,
      cell: (batch) => countUnits(batch.qtyOnHand, unit),
    },
    {
      header: 'Correction',
      className: 'print:hidden',
      cell: (batch) => (
        <CorrectStockButton batch={batch} unit={unit} isExpired={isExpired(batch)} />
      ),
    },
  ];
  return (
    <Page
      title={medicine.name}
      badge={
        (medicine.scheduleH1 || !medicine.isActive) && (
          <>
            {medicine.scheduleH1 && <StatusBadge tone="warn">Schedule H1</StatusBadge>}
            {!medicine.isActive && <StatusBadge tone="quiet">No longer sold</StatusBadge>}
          </>
        )
      }
      back={{ href: '/pharmacy/medicines', label: 'Back to the medicines' }}
      tabs={<PharmacyLinks actor={actor} />}
      actions={
        <>
          <MedicineButton medicine={medicine} />
          <LinkButton href={`/pharmacy/stock-in?medicine=${id}`} icon="add">
            Add stock
          </LinkButton>
        </>
      }
    >
      <div>
        <p className="text-title font-semibold tabular-nums">
          {sellable > 0 ? `${countUnits(sellable, unit)} in stock` : 'Out of stock'}
        </p>
        {/* The title of the page cuts off a long name. */}
        <p className="wrap-break-word text-quiet">
          {[medicine.name, medicine.manufacturer].filter(Boolean).join(', ')}
        </p>
      </div>
      <DataTable
        caption="Batches in stock, the next to sell first"
        rows={present}
        rowKey={(batch) => batch.id}
        columns={columns}
        empty={
          <EmptyState title="No stock">
            Enter the packs you received with &ldquo;Add stock&rdquo;.
          </EmptyState>
        }
      />
      {usedUp.length > 0 && (
        <details>
          <summary className="min-h-control cursor-pointer py-2.5 font-semibold">
            Used up batches ({usedUp.length})
          </summary>
          <DataTable
            caption="Batches with nothing left"
            rows={usedUp}
            rowKey={(batch) => batch.id}
            columns={columns}
            empty={null}
          />
        </details>
      )}
    </Page>
  );
}
