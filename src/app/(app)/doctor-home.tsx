import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { Icon } from '@/components/icon';
import { Split } from '@/components/split';
import { istDate } from '@/domain/dates';
import { listSummaryWork, type SummaryStay } from '@/services/summaries';
import { type Home, HomePage, ShortList } from './home-parts';

const rowOf = (
  { admissionId, patientId, patientName, uhid, ipNo, room }: SummaryStay,
  /** "Admitted 27 Dec 2026" */
  what: string
) => ({
  key: admissionId,
  personId: patientId,
  href: `/ipd/${admissionId}/summary`,
  name: patientName,
  below: (
    <>
      <p>
        {uhid}, <span className="whitespace-nowrap">{ipNo}</span>
      </p>
      <p>
        {what}
        {room && `, ${room}`}
      </p>
    </>
  ),
  end: (
    <span className="inline-block align-middle text-quiet">
      <Icon name="chevron" />
    </span>
  ),
});
export const admittedRow = (stay: SummaryStay) =>
  rowOf(stay, `Admitted ${formatDay(istDate(stay.admittedAt))}`);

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
            rows={signed.map((stay) =>
              rowOf(stay, `Signed ${formatDay(istDate(stay.signedAt))}`)
            )}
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
