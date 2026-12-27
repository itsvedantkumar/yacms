'use client';

import { type ReactNode, useState } from 'react';
import { Button } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { TextField } from '@/components/field';
import { Page } from '@/components/page';
import { StatusBadge } from '@/components/status-badge';
import { countUnits, formatExpiry } from '@/domain/stock';
import type { ListedMedicine, StockBatch } from '@/services/stock';
import { ExpiryCell, MrpCell } from '../batch-cells';
import { AddMedicineButton } from './add-medicine-button';

type Props = {
  medicines: ListedMedicine[];
  suppliers: string[];
  /** From the server, so that a page open over midnight is of one day. */
  today: string;
  tabs: ReactNode;
  stockInButton: ReactNode;
};

/**
 * Medicines, never batches, so that no medicine is cut in two. With many hundreds of rows
 * every letter typed in the search would be felt on a slow computer.
 */
const FIRST_SHOWN = 100;

/** A batch in stock, or a medicine without any. */
type Row = {
  medicine: ListedMedicine;
  batch: StockBatch | null;
  /** The row that tells about the medicine; those below it only repeat the name. */
  isFirst: boolean;
};

/** The page of all medicines, batch by batch, narrowed down while typing. */
export function MedicineList({
  medicines,
  suppliers,
  today,
  tabs,
  stockInButton,
}: Props) {
  const [typed, setTyped] = useState('');
  const [showsAll, setShowsAll] = useState(false);
  const hasMedicines = medicines.length > 0;
  const found = findMedicines(medicines, typed.trim().toLowerCase());
  const shown = showsAll ? found : found.slice(0, FIRST_SHOWN);
  return (
    <Page
      title="Medicines"
      tabs={tabs}
      filters={
        hasMedicines && (
          <div className="md:w-search">
            <TextField
              label="Find a medicine"
              type="search"
              placeholder="Name, manufacturer or batch"
              autoFocus
              maxLength={60}
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
                setShowsAll(false);
              }}
            />
          </div>
        )
      }
      actions={
        <>
          <AddMedicineButton suppliers={suppliers} />
          {stockInButton}
        </>
      }
    >
      <DataTable
        caption="Medicines and their batches in stock"
        rows={shown.flatMap(toRows)}
        rowKey={({ medicine, batch }) => (batch ? batch.id : `none-${medicine.id}`)}
        rowHref={({ medicine }) => `/pharmacy/medicines/${medicine.id}`}
        empty={
          hasMedicines ? (
            <EmptyState title="No medicine or batch like this">
              Check the spelling, or add it with &ldquo;Add medicine&rdquo;.
            </EmptyState>
          ) : (
            <EmptyState title="No medicines yet">
              Enter your first delivery with &ldquo;Add stock&rdquo;.
            </EmptyState>
          )
        }
        columns={[
          {
            header: 'Medicine',
            cell: ({ medicine, isFirst }) =>
              isFirst ? (
                <MedicineCell medicine={medicine} today={today} />
              ) : (
                <span className="font-normal text-quiet">{medicine.name}</span>
              ),
          },
          { header: 'Batch', cell: ({ batch }) => batch?.batchNo },
          {
            header: 'Mfg.',
            className: 'tabular-nums',
            cell: ({ batch }) => batch?.mfgDate && formatExpiry(batch.mfgDate),
          },
          {
            header: 'Expiry',
            cell: ({ batch }) =>
              batch && (
                <ExpiryCell expiry={batch.expiry} isExpired={batch.expiry < today} />
              ),
          },
          {
            header: 'MRP',
            isNumber: true,
            cell: ({ batch }) => batch && <MrpCell batch={batch} />,
          },
          {
            header: 'In stock',
            isNumber: true,
            cell: ({ medicine, batch }) =>
              batch ? (
                <StockCell batch={batch} unit={medicine.unit} today={today} />
              ) : (
                <StatusBadge tone="bad">Out of stock</StatusBadge>
              ),
          },
        ]}
      />
      {shown.length < found.length && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-quiet">
            These are the first {shown.length} of {found.length} medicines by name.
          </p>
          <Button className="print:hidden" onClick={() => setShowsAll(true)}>
            Show all
          </Button>
        </div>
      )}
    </Page>
  );
}

type Found = { medicine: ListedMedicine; batches: StockBatch[] };

/** With all its batches when the medicine itself is found, else with those found by number. */
function findMedicines(medicines: ListedMedicine[], text: string): Found[] {
  return medicines.flatMap((medicine) => {
    const { name, manufacturer, batches } = medicine;
    if (`${name} ${manufacturer ?? ''}`.toLowerCase().includes(text)) {
      return [{ medicine, batches }];
    }
    const some = batches.filter(({ batchNo }) => batchNo.toLowerCase().includes(text));
    return some.length > 0 ? [{ medicine, batches: some }] : [];
  });
}

function toRows({ medicine, batches }: Found): Row[] {
  if (batches.length === 0) return [{ medicine, batch: null, isFirst: true }];
  return batches.map((batch, i) => ({ medicine, batch, isFirst: i === 0 }));
}

/** Says that expired packs are not for sale: the total beside the name leaves them out. */
function StockCell({
  batch,
  unit,
  today,
}: {
  batch: StockBatch;
  unit: string;
  today: string;
}) {
  const count = countUnits(batch.qtyOnHand, unit);
  if (batch.expiry >= today) return count;
  return <span className="text-quiet">{count}, not for sale</span>;
}

function MedicineCell({ medicine, today }: { medicine: ListedMedicine; today: string }) {
  const { name, manufacturer, unit, inStock, batches, isActive, reorderLevel } = medicine;
  const sellable = batches.filter(({ expiry }) => expiry >= today).length;
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2">
        {name}
        {!isActive && <StatusBadge tone="quiet">No longer sold</StatusBadge>}
        {isActive && inStock > 0 && inStock <= reorderLevel && (
          <StatusBadge tone="warn">Running low</StatusBadge>
        )}
        {inStock === 0 && batches.length > 0 && (
          <StatusBadge tone="bad">Out of stock</StatusBadge>
        )}
      </span>
      <div className="text-small font-normal text-quiet">{manufacturer}</div>
      {batches.length > 1 && inStock > 0 && (
        <div className="text-small font-normal text-quiet tabular-nums">
          {countUnits(inStock, unit)} in {sellable} {sellable === 1 ? 'batch' : 'batches'}
          {sellable < batches.length && ', without expired stock'}
        </div>
      )}
    </>
  );
}
