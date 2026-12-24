'use client';

import { useState } from 'react';
import { Button, LinkButton } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { Panel } from '@/components/panel';
import { countUnits } from '@/domain/stock';
import type { AddedStock, DeliveryMedicine } from '@/services/stock';
import { DeliveryForm } from './delivery-form';

type Props = { firstMedicine: DeliveryMedicine | null; suppliers: string[] };

/** One delivery after the other. */
export function StockIn({ firstMedicine, suppliers }: Props) {
  const [added, setAdded] = useState<AddedStock[]>();
  const [isFirst, setIsFirst] = useState(true);
  if (!added) {
    return (
      <DeliveryForm
        firstMedicine={isFirst ? firstMedicine : null}
        suppliers={suppliers}
        onSaved={setAdded}
      />
    );
  }
  return (
    <>
      <Panel>
        <div role="status" className="mb-3">
          <h2>Stock added</h2>
        </div>
        <DataTable
          caption="Added to stock"
          rows={added.map((row, index) => ({ ...row, index }))}
          rowKey={(row) => row.index}
          rowHref={(row) => `/pharmacy/medicines/${row.medicineId}`}
          empty={null}
          columns={[
            { header: 'Medicine', cell: (row) => row.medicineName },
            { header: 'Batch', cell: (row) => row.batchNo },
            {
              header: 'Added',
              isNumber: true,
              cell: (row) => countUnits(row.units, row.unit),
            },
          ]}
        />
      </Panel>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          autoFocus
          onClick={() => {
            setAdded(undefined);
            setIsFirst(false);
          }}
        >
          Enter another delivery
        </Button>
        <LinkButton href="/pharmacy/medicines">See all medicines</LinkButton>
      </div>
    </>
  );
}
