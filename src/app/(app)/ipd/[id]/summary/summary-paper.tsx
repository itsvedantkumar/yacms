import type { ReactNode } from 'react';
import { Facts, PaperFooter, PaperSheet, SellerHeader } from '@/components/document';
import {
  ageAndSex,
  DISCHARGE_TYPE_LABELS,
  formatDateTime,
  formatDay,
} from '@/components/format';
import { istDate } from '@/domain/dates';
import type { TakeHomeMedicine } from '@/domain/summary';
import type { Signature, SummaryView } from '@/services/summaries';
import { VITAL_LABELS } from './vitals';

/**
 * What the patient and the next doctor act on, so it says in words what is not there. Only
 * for a signed version, whose signature is asked for on its own.
 */
export function SummaryPaper({
  view,
  signature,
  printedBy,
}: {
  view: SummaryView;
  signature: Signature;
  printedBy: string;
}) {
  const { admission, patient, doctor, version, content, replacedBy, seller } = view;
  const about = { patient, paper: `Discharge summary, ${admission.ipNo}` };
  const vitals = VITAL_LABELS.filter(({ name }) => content.vitals[name]);
  // The same person must not have two qualifications on one paper.
  const { qualification } = doctor.name === signature.name ? signature : doctor;
  return (
    <PaperSheet size="full" about={about}>
      <SellerHeader seller={seller} title="Discharge summary" />
      {(replacedBy || version > 1) && (
        <p className="mt-4 border border-black px-3 py-2 text-paper-strong font-bold">
          {replacedBy
            ? 'Replaced by a corrected version'
            : `Corrected summary, version ${version}`}
        </p>
      )}
      <Facts
        facts={[
          { label: 'Patient', value: patient.name },
          { label: 'Patient ID', value: patient.uhid },
          {
            label: 'Age and sex',
            value: ageAndSex(patient, content.dischargeDate ?? undefined),
          },
          { label: 'Admission no.', value: admission.ipNo },
          { label: 'Admitted on', value: formatDay(istDate(admission.admittedAt)) },
          content.dischargeDate !== null && {
            label: 'Discharged on',
            value: formatDay(content.dischargeDate),
          },
          content.dischargeType !== null && {
            label: 'Discharge type',
            value: DISCHARGE_TYPE_LABELS[content.dischargeType],
          },
          { label: 'Doctor', value: withQualification(doctor.name, qualification) },
        ]}
      />
      {vitals.length > 0 && (
        <Part title="Vitals at discharge">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 wide:grid-cols-3">
            {vitals.map(({ name, onPaper }) => (
              <div key={name} className="min-w-0">
                <dt className="text-paper-small text-paper-quiet">{onPaper}</dt>
                <dd className="font-semibold wrap-anywhere">{content.vitals[name]}</dd>
              </div>
            ))}
          </dl>
        </Part>
      )}
      <Part title="Diagnosis">
        <Words>{content.diagnosis}</Words>
      </Part>
      <Part title="Treatment given">
        <Words>{content.treatment}</Words>
      </Part>
      {content.medicines.length === 0 ? (
        <Part title="Medicines to take home">None</Part>
      ) : (
        <Medicines medicines={content.medicines} />
      )}
      {/* On one sheet, so that a signature never stands alone or without its date. */}
      <div className="break-inside-avoid">
        <Part title="Follow-up">
          <Words>{content.followUp}</Words>
        </Part>
        <div className="mt-10 ml-auto w-fit max-w-full wrap-anywhere">
          <p className="text-paper-strong font-bold">
            Signed by {withQualification(signature.name, signature.qualification)}
          </p>
          {signature.registrationNo && <p>Reg. no. {signature.registrationNo}</p>}
          <p>{formatDateTime(signature.at)}</p>
        </div>
        <PaperFooter by={`Printed by ${printedBy}`} seller={seller} about={about} />
      </div>
    </PaperSheet>
  );
}

const withQualification = (name: string, qualification: string | null) =>
  [name, qualification].filter(Boolean).join(', ');

/**
 * The heading stands left of its text. It floats: Safari cannot go on with a grid on the
 * next sheet, and no line of this may be lost.
 */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flow-root border-t border-paper-line py-4">
      <h3 className="mb-1 font-bold wide:float-left wide:w-32">{title}</h3>
      <div className="wide:ml-36">{children}</div>
    </section>
  );
}

function Words({ children }: { children: string }) {
  return <p className="whitespace-pre-wrap wrap-anywhere">{children}</p>;
}

const CELL =
  'py-1.5 pl-3 phone:flex phone:justify-between phone:gap-4 phone:p-0 phone:text-right phone:empty:hidden';

/**
 * Over the full width, unlike the texts, so that few cells need a second line. On the
 * screen of a phone each medicine is a block with labels, as in `DataTable`; on paper from
 * a phone it is this table. The roles are spelled out for the same reason as there.
 */
function Medicines({ medicines }: { medicines: TakeHomeMedicine[] }) {
  return (
    <section className="border-t border-paper-line py-4">
      <h3 className="mb-2 font-bold">Medicines to take home</h3>
      <table role="table" className="w-full table-fixed border-collapse phone:block">
        <thead role="rowgroup" className="phone:sr-only">
          <tr
            role="row"
            className="border-y border-black text-left align-bottom text-paper-small"
          >
            <th role="columnheader" className="w-3/10 py-1.5 font-semibold">
              Medicine
            </th>
            <th role="columnheader" className="w-3/20 py-1.5 pl-3 font-semibold">
              Dose
            </th>
            <th role="columnheader" className="w-3/8 py-1.5 pl-3 font-semibold">
              When
            </th>
            <th role="columnheader" className="w-7/40 py-1.5 pl-3 font-semibold">
              For how long
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="phone:block">
          {medicines.map(({ name, dose, when, days }, i) => (
            <tr
              key={i}
              role="row"
              className="break-inside-avoid border-b border-paper-line align-top wrap-break-word last:border-b-0 phone:block phone:space-y-1 phone:py-2"
            >
              <td
                role="cell"
                data-label="Medicine"
                className="py-1.5 font-semibold phone:block phone:p-0"
              >
                {name}
              </td>
              <td role="cell" data-label="Dose" className={CELL}>
                {dose}
              </td>
              <td role="cell" data-label="When" className={CELL}>
                {when}
              </td>
              <td role="cell" data-label="For how long" className={CELL}>
                {days}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
