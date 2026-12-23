import { BILL_TYPE_LABELS } from '@/components/format';
import { istDate } from '@/domain/dates';
import { dues } from '@/services/patient-history';
import { csvRoute, rupees } from '../../csv-route';

export const GET = csvRoute(async (db, actor) => ({
  name: `pending-payments-${istDate()}`,
  header: [
    'Date',
    'Bill',
    'Department',
    'Patient ID',
    'Patient',
    'Phone',
    'Total',
    'Paid',
    'Balance',
  ],
  rows: (await dues(db, actor)).map((bill) => [
    istDate(bill.createdAt),
    bill.billNo,
    BILL_TYPE_LABELS[bill.type],
    bill.uhid,
    bill.patientName,
    bill.phone,
    rupees(bill.totalPaise),
    rupees(bill.paidPaise),
    rupees(bill.balancePaise),
  ]),
}));
