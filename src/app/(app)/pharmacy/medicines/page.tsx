import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { getDb } from '@/db/client';
import { listMedicines } from '@/services/stock';
import { PharmacyLinks } from '../pharmacy-links';
import { MedicineList } from './medicine-list';

export const metadata: Metadata = { title: 'Medicines' };

export default async function MedicinesPage() {
  const actor = await requirePermission('stock.manage');
  const medicines = await listMedicines(await getDb(), actor);
  return <MedicineList medicines={medicines} tabs={<PharmacyLinks actor={actor} />} />;
}
