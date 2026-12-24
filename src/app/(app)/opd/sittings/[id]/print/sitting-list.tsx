import { PaperSheet } from '@/components/document';
import { ageAndSex, formatDateTime, formatDay, formatTime } from '@/components/format';
import { formatINR } from '@/domain/money';
import type { OpdDoctor, Visit } from '@/services/appointments';

type Props = {
  doctorName: string;
  date: string;
  sitting: OpdDoctor['sittings'][number];
};

/** For calling patients in by token without a screen. Cancelled visits are left out. */
export function SittingList({ doctorName, date, sitting }: Props) {
  const visits = sitting.visits.filter(({ status }) => status === 'booked');
  return (
    <PaperSheet>
      <header className="border-b-2 border-black pb-3">
        <h2 className="text-paper-title font-bold">{doctorName}</h2>
        <p className="text-paper-strong font-semibold tabular-nums">
          {formatDay(date)}, {formatTime(sitting.startTime)} to{' '}
          {formatTime(sitting.endTime)}
        </p>
        <p className="tabular-nums">
          {visits.length} booked. Printed {formatDateTime(new Date())}.
        </p>
      </header>
      <table className="w-full border-collapse text-paper-strong">
        <thead>
          <tr className="border-b border-black text-left text-paper-body">
            <th className="w-16 py-1.5 font-semibold">Token</th>
            <th className="font-semibold">Patient</th>
            <th className="pl-3 text-right font-semibold">Fee</th>
          </tr>
        </thead>
        <tbody>
          {visits.map((visit) => (
            <tr
              key={visit.id}
              className="break-inside-avoid border-b border-paper-line align-top"
            >
              <td className="py-2 text-paper-title font-bold tabular-nums">
                {visit.tokenNo}
              </td>
              <td className="py-2 wrap-anywhere">
                {visit.patient.name}
                <div className="text-paper-body text-paper-quiet">
                  {ageAndSex(visit.patient)}
                </div>
              </td>
              <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">
                {feeText(visit)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {visits.length === 0 && <p className="py-3">No visits booked.</p>}
    </PaperSheet>
  );
}

function feeText({ bill, feePaise }: Visit): string {
  const duePaise = bill ? bill.balancePaise : feePaise;
  if (duePaise > 0) return `${formatINR(duePaise)} to pay`;
  if (duePaise < 0) return 'Refund due';
  return bill ? 'Paid' : 'No fee';
}
