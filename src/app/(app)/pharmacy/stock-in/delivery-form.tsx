'use client';

import { type KeyboardEvent, useId, useState } from 'react';
import { Button } from '@/components/button';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import { SearchBox } from '@/components/search-box';
import { SubmitButton } from '@/components/submit-button';
import { useForm, useRequestId } from '@/components/use-form';
import type { AddedStock, DeliveryMedicine } from '@/services/stock';
import { MedicineDialog } from '../medicines/medicine-button';
import { saveDelivery } from './actions';
import { type DeliveryRow, DeliveryRows, newRow } from './delivery-rows';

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
  const suppliersId = useId();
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
      <form onSubmit={form.onSubmit} onKeyDown={focusNextOnEnter}>
        <Panel className="space-y-5">
          <div className="max-w-md">
            <TextField
              label="Supplier"
              optional
              autoCapitalize="words"
              enterKeyHint="next"
              maxLength={100}
              list={suppliersId}
              autoFocus={knownSupplier === ''}
              value={supplier}
              onChange={(event) => setSupplier(event.target.value)}
              error={form.errors.supplier}
            />
            <datalist id={suppliersId}>
              {suppliers.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <DeliveryRows
            rows={rows}
            onChange={setRows}
            errorOf={errorOf}
            // The one there from the start waits for the supplier.
            skipFocusKey={knownSupplier === '' ? firstRow?.key : undefined}
          />
          <div className="grid items-start gap-x-3 sm:grid-cols-[minmax(0,1fr)_auto] md:max-w-2xl">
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
              emptyText="Not on the list yet. Add it as a new medicine."
              error={rows.length === 0 ? form.errors.rows : undefined}
            />
            {/* Level with the box, below its label. */}
            <Button className="sm:mt-8" onClick={() => setIsAddingNew(true)}>
              New medicine
            </Button>
          </div>
          <FormError state={form.state} />
          <div className="md:max-w-xs">
            <SubmitButton isPending={form.isPending} sticky>
              Save stock
            </SubmitButton>
          </div>
        </Panel>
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

function focusNextOnEnter(event: KeyboardEvent<HTMLFormElement>) {
  const { target, currentTarget } = event;
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  // The search has used the key already.
  if (event.defaultPrevented || !(target instanceof HTMLInputElement)) return;
  event.preventDefault();
  const boxes = [...currentTarget.querySelectorAll('input')];
  const next = boxes[boxes.indexOf(target) + 1];
  next?.focus();
  next?.select();
}
