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
        <h1 className="text-[20px]/7 font-bold tracking-normal md:text-[20px]/7">
          {doctorName}
        </h1>
        <p className="text-[16px]/6 font-semibold tabular-nums">
          {formatDay(date)}, {formatTime(sitting.startTime)} to{' '}
          {formatTime(sitting.endTime)}
        </p>
        <p className="tabular-nums">
          {visits.length} booked. Printed {formatDateTime(new Date())}.
        </p>
      </header>
      <table className="w-full border-collapse text-[16px]/6">
        <thead>
          <tr className="border-b border-black text-left text-[14px]/5">
            <th className="w-16 py-1.5 font-semibold">Token</th>
            <th className="font-semibold">Patient</th>
            <th className="pl-3 text-right font-semibold">Fee</th>
          </tr>
        </thead>
        <tbody>
          {visits.map((visit) => (
            <tr
              key={visit.id}
              className="break-inside-avoid border-b border-neutral-300 align-top"
            >
              <td className="py-2 text-[20px]/6 font-bold tabular-nums">
                {visit.tokenNo}
              </td>
              <td className="py-2 wrap-anywhere">
                {visit.patient.name}
                <div className="text-[13px]/5 text-neutral-700">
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
