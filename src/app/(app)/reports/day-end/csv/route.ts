import { dayParam } from '@/components/date-filter';
import { MODE_CHOICES } from '@/components/format';
import { dayEnd } from '@/services/reports';
import { csvRoute, rupees } from '../../csv-route';

export const GET = csvRoute(async (db, actor, query) => {
  const date = dayParam(query.get('date') ?? undefined);
  const { staff, totals } = await dayEnd(db, actor, { date });
  return {
    name: `day-end-${date}`,
    header: ['Date', 'Staff', ...MODE_CHOICES.map(({ label }) => label), 'Total'],
    rows: [...staff, { name: 'Total', ...totals }].map((row) => [
      date,
      row.name,
      ...MODE_CHOICES.map(({ value }) => rupees(row[`${value}Paise`])),
      rupees(row.totalPaise),
    ]),
  };
});
