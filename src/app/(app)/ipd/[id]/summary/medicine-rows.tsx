'use client';

import { useRef, useState } from 'react';
import { Button, TextButton } from '@/components/button';
import { FieldError } from '@/components/field';
import type { TakeHomeMedicine } from '@/domain/summary';
import { GrowingField } from './growing-field';

export type MedicineRow = TakeHomeMedicine & { key: string };

type Props = {
  rows: MedicineRow[];
  onChange: (rows: MedicineRow[]) => void;
  errorOf: (row: MedicineRow, name: keyof TakeHomeMedicine) => string | undefined;
  /** About the list as a whole. */
  error?: string;
};

/** One block for each medicine, in the words the patient will read. */
export function MedicineRows({ rows, onChange, errorOf, error }: Props) {
  const addButton = useRef<HTMLButtonElement>(null);
  // Those there from the start leave the focus alone.
  const [addedKey, setAddedKey] = useState('');

  function add() {
    const key = crypto.randomUUID();
    setAddedKey(key);
    onChange([...rows, { key, name: '', dose: '', when: '', days: '' }]);
  }
  return (
    <div>
      <p className="text-small text-quiet">
        Write it the way the patient should read it, for example: 1 tablet, morning and
        night after food, 5 days.
      </p>
      {rows.map((row, i) => {
        const cell = (name: keyof TakeHomeMedicine) => ({
          value: row[name],
          error: errorOf(row, name),
          onChange: ({ target }: { target: { value: string } }) =>
            onChange(
              rows.map((old) => (old === row ? { ...old, [name]: target.value } : old))
            ),
        });
        return (
          <div
            key={row.key}
            role="group"
            aria-label={`Medicine ${i + 1}`}
            className="grid grid-cols-6 items-start gap-3 border-b border-line py-4 sm:grid-cols-4"
          >
            <div className="col-span-full row-start-1">
              <GrowingField
                label="Medicine"
                autoFocus={row.key === addedKey}
                {...cell('name')}
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <GrowingField label="Dose" {...cell('dose')} />
            </div>
            <div className="col-span-4 sm:col-span-2">
              <GrowingField label="When" {...cell('when')} />
            </div>
            <div className="col-span-full sm:col-span-1">
              <GrowingField label="For how long" {...cell('days')} />
            </div>
            {/* In the line of the first label, but after the boxes with the Tab key. */}
            <TextButton
              className="col-span-full row-start-1 -mt-3 self-start justify-self-end"
              aria-label={`Remove ${row.name.trim() || `medicine ${i + 1}`}`}
              onClick={() => {
                onChange(rows.filter((old) => old !== row));
                // The button that had the focus goes with the row.
                addButton.current!.focus();
              }}
            >
              Remove
            </TextButton>
          </div>
        );
      })}
      <Button ref={addButton} icon="add" className="mt-4" onClick={add}>
        Add a medicine
      </Button>
      <FieldError>{error}</FieldError>
    </div>
  );
}
