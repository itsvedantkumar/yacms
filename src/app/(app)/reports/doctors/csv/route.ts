import { doctorWise } from '@/services/reports';
import { csvRoute, rupees } from '../../csv-route';
import { daysParam } from '../../days';

export const GET = csvRoute(async (db, actor, query) => {
  const days = daysParam(Object.fromEntries(query));
  const { doctors, totals } = await doctorWise(db, actor, days);
  return {
    name: `doctor-collection-${days.from}-to-${days.to}`,
    header: [
      'From',
      'To',
      'Doctor',
      'Items',
      'Billed',
      "Doctor's share",
      "Clinic's share",
    ],
    rows: [...doctors, { name: 'Total', ...totals }].map((row) => [
      days.from,
      days.to,
      row.name,
      row.count,
      rupees(row.amountPaise),
      rupees(row.doctorPaise),
      rupees(row.clinicPaise),
    ]),
  };
});
