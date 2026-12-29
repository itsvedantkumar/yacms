import type { Metadata } from 'next';
import Link from 'next/link';
import { orNotFound, requirePermission, uuidParam } from '@/auth/page-access';
import { can } from '@/auth/permissions';
import { linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { PhotoStrip } from '@/components/photo-strip';
import { Split } from '@/components/split';
import { getDb } from '@/db/client';
import { countUnits, formatExpiry } from '@/domain/stock';
import { deliveryPhotos } from '@/services/photos';
import { getDelivery, type SavedDelivery } from '@/services/stock';
import { MrpCell } from '../../batch-cells';
import { PharmacyLinks } from '../../pharmacy-links';

export const metadata: Metadata = { title: 'Delivery' };

type Props = { params: Promise<{ id: string }> };

/** What was entered, beside the bill of the supplier. */
export default async function DeliveryPage({ params }: Props) {
  const actor = await requirePermission('stock.manage');
  const id = uuidParam((await params).id);
  const db = await getDb();
  const { receivedOn, supplier, by, lines } = await orNotFound(
    getDelivery(db, actor, id)
  );
  const photos = await deliveryPhotos(db, actor, id);
  return (
    <Page
      title="Delivery"
      subtitle={formatDay(receivedOn)}
      back={{ href: '/pharmacy/medicines', label: 'Back to the medicines' }}
      tabs={<PharmacyLinks actor={actor} />}
      flush
    >
      <Split
        mode="compare"
        pane={
          <section>
            <h2 className="mb-3">Supplier&apos;s bill</h2>
            {photos.length > 0 ? (
              <PhotoStrip
                photos={photos}
                label="Supplier's bill"
                size="column"
                canRemove={can(actor, 'photo.remove')}
              />
            ) : (
              <EmptyState title="No photo of the bill">
                This delivery was saved without one.
              </EmptyState>
            )}
          </section>
        }
      >
        <section>
          <h2>What was entered</h2>
          <p className="mb-3 wrap-anywhere text-quiet">
            {supplier ? `From ${supplier}` : 'Supplier not given'}, entered by {by}
          </p>
          <Entries lines={lines} />
        </section>
      </Split>
    </Page>
  );
}

function Entries({ lines }: Pick<SavedDelivery, 'lines'>) {
  return (
    <DataTable
      caption="Medicines of this delivery"
      rows={lines}
      rowKey={({ medicineId, batchNo }) => `${medicineId} ${batchNo}`}
      empty={null}
      columns={[
        {
          header: 'Medicine',
          cell: ({ medicineId, medicineName }) => (
            <Link href={`/pharmacy/medicines/${medicineId}`} className={linkClass}>
              {medicineName}
            </Link>
          ),
        },
        { header: 'Batch', cell: ({ batchNo }) => batchNo },
        {
          header: 'Expiry',
          cell: ({ expiry }) => (
            <span className="tabular-nums">{formatExpiry(expiry)}</span>
          ),
        },
        {
          header: 'Quantity',
          isNumber: true,
          cell: ({ units, packSize, unit }) =>
            packSize === 1 ? (
              countUnits(units, unit)
            ) : (
              // The bill of a supplier counts packs.
              <>
                {countUnits(units / packSize, 'pack')}
                <div className="text-small text-quiet">{countUnits(units, unit)}</div>
              </>
            ),
        },
        {
          header: 'MRP',
          isNumber: true,
          // Beside the photo there is no room for a long amount and its pack in one line.
          cell: (line) => (
            <span className="whitespace-normal">
              <MrpCell batch={line} />
            </span>
          ),
        },
      ]}
    />
  );
}
