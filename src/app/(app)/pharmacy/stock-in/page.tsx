import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { formKey } from '@/components/form-key';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { getDeliveryMedicine, listSuppliers } from '@/services/stock';
import { StockIn } from './stock-in';

export const metadata: Metadata = { title: 'Add stock' };

type Props = { searchParams: Promise<{ medicine?: string }> };

export default async function StockInPage({ searchParams }: Props) {
  const actor = await requirePermission('stock.manage');
  const db = await getDb();
  const params = await searchParams;
  const { medicine } = params;
  const [firstMedicine, suppliers] = await Promise.all([
    medicine ? orNotFound(getDeliveryMedicine(db, actor, idParam(medicine))) : null,
    listSuppliers(db, actor),
  ]);
  const back = firstMedicine
    ? { href: `/pharmacy/medicines/${firstMedicine.id}`, label: 'Back to the medicine' }
    : { href: '/pharmacy', label: 'Back to Pharmacy' };
  return (
    <Page title="Add stock" back={back} width="form">
      <StockIn
        key={formKey(params)}
        firstMedicine={firstMedicine}
        suppliers={suppliers}
      />
    </Page>
  );
}
