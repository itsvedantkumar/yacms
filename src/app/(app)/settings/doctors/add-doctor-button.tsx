'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog } from '@/components/dialog';
import { DoctorForm } from './doctor-form';

export function AddDoctorButton() {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Button variant="primary" icon="add" onClick={() => setIsOpen(true)}>
        Add doctor
      </Button>
      {isOpen && (
        <Dialog title="Add doctor" onClose={close}>
          <DoctorForm onCancel={close} />
        </Dialog>
      )}
    </>
  );
}
