import type { Metadata } from 'next';
import Link from 'next/link';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { type Column, DataTable } from '@/components/data-table';
import { formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { countUnits } from '@/domain/stock';
import { getMedicine, type ReceivedBatch } from '@/services/stock';
import { ExpiryCell, MrpCell } from '../../batch-cells';
import { PharmacyLinks } from '../../pharmacy-links';
import { CorrectStockButton } from './correct-stock-button';
import { EditMedicineButton } from './edit-medicine-button';
import { MfgDateButton } from './mfg-date-button';

export const metadata: Metadata = { title: 'Medicine' };

type Props = { params: Promise<{ id: string }> };

export default async function MedicinePage({ params }: Props) {
  const actor = await requirePermission('stock.manage');
  const id = idParam((await params).id);
  const { medicine, batches } = await orNotFound(getMedicine(await getDb(), actor, id));
  const today = istDate();
  const isExpired = (batch: ReceivedBatch) => batch.expiry < today;
  const present = batches.filter((batch) => batch.qtyOnHand > 0);
  const usedUp = batches.filter((batch) => batch.qtyOnHand === 0);
  const sellable = present
    .filter((batch) => !isExpired(batch))
    .reduce((total, batch) => total + batch.qtyOnHand, 0);
  const { unit } = medicine;

  const columns: Column<ReceivedBatch>[] = [
    { header: 'Batch', cell: (batch) => batch.batchNo },
    { header: 'Mfg.', cell: (batch) => <MfgDateButton batch={batch} /> },
    {
      header: 'Expiry',
      cell: (batch) => <ExpiryCell expiry={batch.expiry} isExpired={isExpired(batch)} />,
    },
    { header: 'MRP', isNumber: true, cell: (batch) => <MrpCell batch={batch} /> },
    {
      header: 'Received',
      className: 'wide:pl-8',
      cell: (batch) => (
        <>
          {formatDay(batch.receivedOn)}
          <div className="text-small text-quiet">{batch.supplier}</div>
          {batch.billDeliveryId && (
            <Link
              href={`/pharmacy/deliveries/${batch.billDeliveryId}`}
              className={`text-small ${linkClass}`}
            >
              Supplier&apos;s bill
            </Link>
          )}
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
      // At the right edge, as in the other lists.
      isNumber: true,
      className: 'print:hidden',
      cell: (batch) => (
        <CorrectStockButton batch={batch} unit={unit} isExpired={isExpired(batch)} />
      ),
    },
  ];
  return (
    <Page
      title={medicine.name}
      subtitle={medicine.manufacturer}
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
          <EditMedicineButton medicine={medicine} />
          <LinkButton href={`/pharmacy/stock-in?medicine=${id}`} icon="add">
            Add stock of this medicine
          </LinkButton>
        </>
      }
    >
      <DataTable
        title={sellable > 0 ? `${countUnits(sellable, unit)} in stock` : 'Out of stock'}
        note={present.length > 1 && 'The next to sell is first'}
        caption="Batches in stock, the next to sell first"
        rows={present}
        rowKey={(batch) => batch.id}
        columns={columns}
        empty={
          <p className="text-quiet">
            Enter the packs you received with &ldquo;Add stock&rdquo;.
          </p>
        }
      />
      {usedUp.length > 0 && (
        <details data-card data-flush className="card">
          <summary className="cursor-pointer rounded-card px-gutter py-3.5 font-semibold">
            Used up batches ({usedUp.length})
          </summary>
          <div className="border-t border-line">
            <DataTable
              caption="Batches with nothing left"
              rows={usedUp}
              rowKey={(batch) => batch.id}
              columns={columns}
              empty={null}
            />
          </div>
        </details>
      )}
    </Page>
  );
}
