import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { PageHeader } from '@/components/page-header';
import { getDb } from '@/db/client';
import { listMedicines } from '@/services/stock';
import { PharmacyLinks } from '../pharmacy-links';
import { MedicineButton } from './medicine-button';
import { MedicineTable } from './medicine-table';

export const metadata: Metadata = { title: 'Medicines' };

export default async function MedicinesPage() {
  const actor = await requirePermission('stock.manage');
  const medicines = await listMedicines(await getDb(), actor);
  return (
    <>
      <PharmacyLinks actor={actor} />
      <PageHeader title="Medicines">
        <MedicineButton />
        <LinkButton href="/pharmacy/stock-in" variant="primary">
          Stock in
        </LinkButton>
      </PageHeader>
      <MedicineTable medicines={medicines} />
    </>
  );
}
