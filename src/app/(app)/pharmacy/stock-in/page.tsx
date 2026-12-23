import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { PageHeader } from '@/components/page-header';
import { getDb } from '@/db/client';
import { getDeliveryMedicine, listSuppliers } from '@/services/stock';
import { StockIn } from './stock-in';

export const metadata: Metadata = { title: 'Stock in' };

type Props = { searchParams: Promise<{ medicine?: string }> };

export default async function StockInPage({ searchParams }: Props) {
  const actor = await requirePermission('stock.manage');
  const db = await getDb();
  const { medicine } = await searchParams;
  const [firstMedicine, suppliers] = await Promise.all([
    medicine ? orNotFound(getDeliveryMedicine(db, actor, idParam(medicine))) : null,
    listSuppliers(db, actor),
  ]);
  return (
    <>
      <PageHeader title="Stock in" subtitle="Enter what a supplier has delivered" />
      <StockIn firstMedicine={firstMedicine} suppliers={suppliers} />
    </>
  );
}
