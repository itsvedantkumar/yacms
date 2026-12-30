'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import { SearchBox } from '@/components/search-box';
import { SubmitButton } from '@/components/submit-button';
import { useForm, useRequestId } from '@/components/use-form';
import type { AddedStock, DeliveryMedicine } from '@/services/stock';
import { MedicineDialog } from '../medicines/medicine-dialog';
import { saveDelivery } from './actions';
import { type DeliveryRow, DeliveryRows, newRow } from './delivery-rows';
import { focusNextOnEnter } from './focus-next';
import { SupplierField } from './supplier-field';

type Props = {
  /** Already chosen on another screen. */
  firstMedicine: DeliveryMedicine | null;
  suppliers: string[];
  onSaved: (added: AddedStock[]) => void;
};

/**
 * One row per medicine and batch. Enter goes from box to box and, after the last one, to
 * the search that starts the next row, so the hands stay on the keyboard.
 */
export function DeliveryForm({ firstMedicine, suppliers, onSaved }: Props) {
  const requestId = useRequestId();
  const [firstRow] = useState(() => firstMedicine && newRow(firstMedicine));
  const knownSupplier = firstMedicine?.lastBatch?.supplier ?? '';
  const [supplier, setSupplier] = useState(knownSupplier);
  const [rows, setRows] = useState<DeliveryRow[]>(firstRow ? [firstRow] : []);
  // As the server saw them, which is what its errors are about.
  const [sentRows, setSentRows] = useState(rows);
  const [typedName, setTypedName] = useState('');
  const [pickCount, setPickCount] = useState(0);
  const [isAddingNew, setIsAddingNew] = useState(false);

  const form = useForm(saveDelivery, {
    getInput: () => {
      setSentRows(rows);
      return {
        requestId,
        supplier,
        rows: rows.map(({ medicine, ...row }) => ({ ...row, medicineId: medicine.id })),
      };
    },
    onDone: (data) => onSaved(data!.added),
  });

  function add(medicine: DeliveryMedicine) {
    setRows([...rows, newRow(medicine)]);
    setPickCount(pickCount + 1);
    setTypedName('');
    setIsAddingNew(false);
  }

  /** A problem stays until its box is changed. */
  function errorOf(row: DeliveryRow, name: keyof DeliveryRow): string | undefined {
    const index = sentRows.findIndex(({ key }) => key === row.key);
    if (form.isPending || sentRows[index]?.[name] !== row[name]) return undefined;
    return form.errors[`rows.${index}.${name}`];
  }

  return (
    <>
      <form onSubmit={form.onSubmit} onKeyDown={focusNextOnEnter} className="page-blocks">
        <Panel>
          <SupplierField
            suppliers={suppliers}
            autoFocus={knownSupplier === ''}
            value={supplier}
            onChange={setSupplier}
            error={form.errors.supplier}
          />
        </Panel>
        <Panel className="space-y-5">
          <DeliveryRows
            rows={rows}
            onChange={setRows}
            errorOf={errorOf}
            // The one there from the start waits for the supplier.
            skipFocusKey={knownSupplier === '' ? firstRow?.key : undefined}
          />
          <SearchBox<DeliveryMedicine>
            // Empty again after each medicine.
            key={pickCount}
            label={rows.length > 0 ? 'Next medicine' : 'Medicine'}
            placeholder="Type the name"
            url="/api/medicines/for-delivery"
            itemKey={(medicine) => medicine.id}
            renderItem={(medicine) => (
              <div className="min-w-0">
                <div className="wrap-break-word">{medicine.name}</div>
                <div className="text-small text-quiet">{medicine.manufacturer}</div>
              </div>
            )}
            onPick={add}
            onType={setTypedName}
            emptyText="Not on the list yet."
            action={<Button onClick={() => setIsAddingNew(true)}>Add medicine</Button>}
            error={rows.length === 0 ? form.errors.rows : undefined}
          />
        </Panel>
        <FormError state={form.state} />
        <SubmitButton isPending={form.isPending} sticky>
          Add stock
        </SubmitButton>
      </form>
      {/* Outside the form, whose Enter key it must not get. */}
      {isAddingNew && (
        <MedicineDialog
          name={typedName.trim()}
          onClose={() => setIsAddingNew(false)}
          onSaved={(medicine) => add({ ...medicine, lastBatch: null })}
        />
      )}
    </>
  );
}
