import { EmptyState } from '@/components/empty-state';
import { formatDateTime, formatDay } from '@/components/format';
import { Split } from '@/components/split';
import { istDate } from '@/domain/dates';
import { listSummaryWork, type SummaryStay } from '@/services/summaries';
import { type Home, ShortList } from './home-parts';

const rowOf = ({ admissionId, patientName, uhid, ipNo, room }: SummaryStay) => ({
  key: admissionId,
  href: `/ipd/${admissionId}/summary`,
  name: patientName,
  below: [uhid, ipNo, room].filter(Boolean).join(', '),
});
export const admittedRow = (stay: SummaryStay) => ({
  ...rowOf(stay),
  end: `Admitted ${formatDay(istDate(stay.admittedAt))}`,
});

/** Only the own patients: a doctor sees no OPD list and no money. */
export const DoctorHome: Home = async ({ db, actor }) => {
  const { toSign, admitted, signed } = await listSummaryWork(db, actor);
  if (toSign.length + admitted.length + signed.length === 0) {
    return (
      <div className="page-blocks">
        <EmptyState title="No patients admitted under you" />
      </div>
    );
  }
  return (
    <Split
      mode="stack"
      pane={
        <ShortList
          title="Signed"
          empty="Nothing was signed in the last 30 days."
          rows={signed.map((stay) => ({
            ...rowOf(stay),
            end: formatDateTime(stay.signedAt),
          }))}
        />
      }
    >
      <ShortList
        title="To sign"
        empty="No summary is waiting for you."
        rows={toSign.map(admittedRow)}
      />
      <ShortList
        title="Admitted now"
        empty="No patients admitted under you."
        rows={admitted.map(admittedRow)}
      />
    </Split>
  );
};
