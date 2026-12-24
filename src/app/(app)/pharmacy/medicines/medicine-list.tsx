'use client';

import { type ReactNode, useState } from 'react';
import { LinkButton } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { TextField } from '@/components/field';
import { Page } from '@/components/page';
import { StatusBadge } from '@/components/status-badge';
import { countUnits, formatExpiry } from '@/domain/stock';
import type { MedicineStock } from '@/services/stock';
import { MedicineButton } from './medicine-button';

type Props = { medicines: MedicineStock[]; tabs: ReactNode };

/** The page of all medicines, narrowed down while typing. */
export function MedicineList({ medicines, tabs }: Props) {
  const [typed, setTyped] = useState('');
  const text = typed.trim().toLowerCase();
  const rows = medicines.filter(({ name, manufacturer }) =>
    `${name} ${manufacturer ?? ''}`.toLowerCase().includes(text)
  );
  const hasMedicines = medicines.length > 0;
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
              placeholder="Name or manufacturer"
              autoFocus
              maxLength={60}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
        )
      }
      actions={
        <>
          <MedicineButton />
          <LinkButton href="/pharmacy/stock-in" icon="add">
            Add stock
          </LinkButton>
        </>
      }
    >
      <DataTable
        caption="Medicines and their stock"
        rows={rows}
        rowKey={(row) => row.id}
        rowHref={(row) => `/pharmacy/medicines/${row.id}`}
        empty={
          hasMedicines ? (
            <EmptyState title="No medicine with this name">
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
            cell: (row) => (
              <>
                <span className="flex flex-wrap items-center gap-x-2">
                  {row.name}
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
    </Page>
  );
}

function StockCell({ row }: { row: MedicineStock }) {
  const isLow = row.isActive && row.inStock <= row.reorderLevel;
  if (row.inStock === 0) return <StatusBadge tone="bad">Out of stock</StatusBadge>;
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-x-2">
      {isLow && <StatusBadge tone="warn">Running low</StatusBadge>}
      {countUnits(row.inStock, row.unit)}
    </span>
  );
}
