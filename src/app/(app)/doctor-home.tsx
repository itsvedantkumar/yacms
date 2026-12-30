import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { Split } from '@/components/split';
import { istDate } from '@/domain/dates';
import { listSummaryWork, type SummaryStay } from '@/services/summaries';
import { type Home, HomePage, ShortList } from './home-parts';

const rowOf = ({ admissionId, patientName, uhid, ipNo, room }: SummaryStay) => ({
  key: admissionId,
  href: `/ipd/${admissionId}/summary`,
  name: patientName,
  below: (
    <>
      {uhid}, <span className="whitespace-nowrap">{ipNo}</span>
      {room && `, ${room}`}
    </>
  ),
});
const quietDay = (at: Date, before = '') => (
  <span className="text-small font-normal text-quiet">
    {before}
    {formatDay(istDate(at))}
  </span>
);
export const admittedRow = (stay: SummaryStay) => ({
  ...rowOf(stay),
  end: quietDay(stay.admittedAt, 'Admitted '),
});

/** Only the own patients: a doctor sees no OPD list and no money. */
export const DoctorHome: Home = async ({ db, actor }) => {
  const { toSign, admitted, signed } = await listSummaryWork(db, actor);
  if (toSign.length + admitted.length + signed.length === 0) {
    return (
      <HomePage actor={actor}>
        {actor.doctorId ? (
          <EmptyState title="No patients admitted under you" />
        ) : (
          <EmptyState title="Your login is not linked to a doctor">
            The owner links it in Settings, Staff, to a doctor who is on the list.
          </EmptyState>
        )}
      </HomePage>
    );
  }
  // Each patient stands on the screen once.
  const others = admitted.filter(
    ({ admissionId }) => !toSign.some((stay) => stay.admissionId === admissionId)
  );
  return (
    <HomePage actor={actor}>
      <Split
        mode="aside"
        pane={
          <ShortList
            title="Signed"
            empty="Nothing was signed in the last 30 days."
            rows={signed.map((stay) => ({
              ...rowOf(stay),
              end: quietDay(stay.signedAt),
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
          title={toSign.length > 0 ? 'Also admitted' : 'Admitted now'}
          empty={
            toSign.length > 0
              ? 'No other patients admitted under you.'
              : 'No patients admitted under you.'
          }
          rows={others.map(admittedRow)}
        />
      </Split>
    </HomePage>
  );
};
