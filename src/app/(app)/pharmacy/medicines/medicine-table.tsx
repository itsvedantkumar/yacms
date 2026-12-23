'use client';

import Link from 'next/link';
import { useState } from 'react';
import { linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { TextField } from '@/components/field';
import { StatusBadge } from '@/components/status-badge';
import { countUnits, formatExpiry } from '@/domain/stock';
import type { MedicineStock } from '@/services/stock';

/** All medicines, narrowed down while typing. */
export function MedicineTable({ medicines }: { medicines: MedicineStock[] }) {
  const [typed, setTyped] = useState('');
  const text = typed.trim().toLowerCase();
  const rows = medicines.filter(({ name, manufacturer }) =>
    `${name} ${manufacturer ?? ''}`.toLowerCase().includes(text)
  );
  if (medicines.length === 0) {
    return (
      <EmptyState title="No medicines yet">
        Enter your first delivery with &ldquo;Stock in&rdquo;.
      </EmptyState>
    );
  }
  return (
    <>
      <div className="mb-5 max-w-md">
        <TextField
          label="Find a medicine"
          type="search"
          placeholder="Name or manufacturer"
          autoFocus
          maxLength={60}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
      <DataTable
        caption="Medicines and their stock"
        rows={rows}
        rowKey={(row) => row.id}
        empty={
          <EmptyState title="No medicine with this name">
            Check the spelling, or add it with &ldquo;Add medicine&rdquo;.
          </EmptyState>
        }
        columns={[
          {
            header: 'Medicine',
            cell: (row) => (
              <>
                <span className="flex flex-wrap items-center gap-x-2">
                  <Link href={`/pharmacy/medicines/${row.id}`} className={linkClass}>
                    {row.name}
                  </Link>
                  {!row.isActive && (
                    <StatusBadge tone="quiet">No longer sold</StatusBadge>
                  )}
                </span>
                <div className="text-small font-normal text-quiet">
                  {row.manufacturer}
                </div>
              </>
            ),
          },
          {
            header: 'Next expiry',
            cell: (row) => row.nextExpiry && formatExpiry(row.nextExpiry),
          },
          {
            header: 'In stock',
            isNumber: true,
            cell: (row) => <StockCell row={row} />,
          },
        ]}
      />
    </>
  );
}

function StockCell({ row }: { row: MedicineStock }) {
  const isLow = row.isActive && row.inStock <= row.reorderLevel;
  if (row.inStock === 0) return <StatusBadge tone="bad">Out of stock</StatusBadge>;
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-x-2">
      {isLow && <StatusBadge tone="warn">Low</StatusBadge>}
      {countUnits(row.inStock, row.unit)}
    </span>
  );
}
