import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { orNotFound, requirePermission, uuidParam } from '@/auth/page-access';
import { can } from '@/auth/permissions';
import { linkButtonClass, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { PhotoStrip } from '@/components/photo-strip';
import { Split } from '@/components/split';
import { getDb } from '@/db/client';
import { formatINR } from '@/domain/money';
import { countUnits, formatExpiry } from '@/domain/stock';
import { deliveryPhotos } from '@/services/photos';
import { getDelivery, type SavedDelivery } from '@/services/stock';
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
    >
      <Split
        mode="compare"
        pane={
          <Panel
            title="Supplier's bill"
            note={photos.length > 1 && countUnits(photos.length, 'page')}
          >
            {photos.length > 1 && (
              // Only where the entries stand below all the photos.
              <a
                href="#entered"
                className={`${linkButtonClass} -mt-3 mb-1 beside:hidden print:hidden`}
              >
                What was entered ({countUnits(lines.length, 'line')})
              </a>
            )}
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
          </Panel>
        }
      >
        <div id="entered">
          <Entries
            lines={lines}
            note={
              <span className="wrap-anywhere">
                {supplier ? `From ${supplier}` : 'Supplier not given'}, entered by {by}
              </span>
            }
          />
        </div>
      </Split>
    </Page>
  );
}

function Entries({ lines, note }: Pick<SavedDelivery, 'lines'> & { note: ReactNode }) {
  return (
    <DataTable
      title="What was entered"
      note={note}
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
          // In two lines like the quantity, which leaves the width to the medicine.
          cell: ({ packMrpPaise, packSize }) => (
            <>
              {formatINR(packMrpPaise)}{' '}
              <div className="text-small text-quiet">
                {packSize === 1 ? 'each' : `for ${packSize}`}
              </div>
            </>
          ),
        },
      ]}
    />
  );
}
