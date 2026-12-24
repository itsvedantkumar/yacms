import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { DateFilter, dayParam } from '@/components/date-filter';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { listBills } from '@/services/bills';
import { BILL_LIMIT, BillList } from '../../bills/bill-list';
import { daysAgo } from '../../reports/days';
import { LabLinks, labBillButton } from '../lab-links';

export const metadata: Metadata = { title: 'Lab bills' };

type Props = {
  searchParams: Promise<{ from?: string | string[]; to?: string | string[] }>;
};

export default async function LabBillsPage({ searchParams }: Props) {
  const actor = await requirePermission('bill.read.lab');
  const params = await searchParams;
  // Seven days, today included.
  const from = dayParam(params.from, daysAgo(6));
  const to = dayParam(params.to);
  const bills = await listBills(await getDb(), actor, {
    type: 'lab',
    fromDate: from,
    toDate: to,
    limit: BILL_LIMIT,
  });
  return (
    <Page
      title="Lab bills"
      tabs={<LabLinks actor={actor} />}
      filters={<DateFilter action="/lab/bills" from={from} to={to} />}
      actions={labBillButton(actor)}
    >
      <BillList type="lab" bills={bills} />
    </Page>
  );
}
