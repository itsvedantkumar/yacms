import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { listMedicines, listSuppliers } from '@/services/stock';
import { PharmacyButtons, PharmacyLinks } from '../pharmacy-links';
import { MedicineList } from './medicine-list';

export const metadata: Metadata = { title: 'Medicines' };

export default async function MedicinesPage() {
  const actor = await requirePermission('stock.manage');
  const db = await getDb();
  const [medicines, suppliers] = await Promise.all([
    listMedicines(db, actor),
    listSuppliers(db, actor),
  ]);
  return (
    <MedicineList
      medicines={medicines}
      suppliers={suppliers}
      today={istDate()}
      tabs={<PharmacyLinks actor={actor} />}
      buttons={<PharmacyButtons actor={actor} />}
    />
  );
}
