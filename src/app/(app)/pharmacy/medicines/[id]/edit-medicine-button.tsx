'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import type { Medicine } from '@/services/stock';
import { MedicineDialog } from '../medicine-dialog';

export function EditMedicineButton({ medicine }: { medicine: Medicine }) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Button icon="edit" onClick={() => setIsOpen(true)}>
        Edit medicine
      </Button>
      {isOpen && <MedicineDialog medicine={medicine} onClose={close} onSaved={close} />}
    </>
  );
}
