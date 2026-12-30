import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { DateFilter, dayParam } from '@/components/date-filter';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { listBills } from '@/services/bills';
import { BILL_LIMIT, BillList } from '../../bills/bill-list';
import { daysAgo } from '../../reports/days';
import { PharmacyButtons, PharmacyLinks } from '../pharmacy-links';

export const metadata: Metadata = { title: 'Pharmacy bills' };

type Props = {
  searchParams: Promise<{ from?: string | string[]; to?: string | string[] }>;
};

export default async function PharmacyBillsPage({ searchParams }: Props) {
  const actor = await requirePermission('bill.read.pharmacy');
  const params = await searchParams;
  // Seven days, today included.
  const from = dayParam(params.from, daysAgo(6));
  const to = dayParam(params.to);
  const bills = await listBills(await getDb(), actor, {
    type: 'pharmacy',
    fromDate: from,
    toDate: to,
    limit: BILL_LIMIT,
  });
  return (
    <Page
      title="Pharmacy bills"
      tabs={<PharmacyLinks actor={actor} />}
      filters={<DateFilter action="/pharmacy/bills" from={from} to={to} />}
      actions={<PharmacyButtons actor={actor} />}
    >
      <BillList type="pharmacy" bills={bills} />
    </Page>
  );
}
