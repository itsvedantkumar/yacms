import type { ReactNode } from 'react';
import type { PatientSummary, Seller } from '@/services/bills/views';
import { ageAndSex } from './format';
import { WholeNumbers } from './whole-numbers';

/** Whose paper it is, and what: "Bill IPD/26-27/000001". */
type About = { patient: PatientSummary; paper: string };
type SheetProps = {
  /** A quarter of an A4 sheet, or all of it. Without it, A5. */
  size?: 'quarter' | 'full';
  about?: About;
  children: ReactNode;
};

const WIDTHS = {
  a5: 'max-w-paper',
  // At the left, for a browser that prints it on a larger sheet.
  quarter: 'max-w-sheet-quarter print:mx-0 print:max-w-paper-quarter',
  full: 'max-w-sheet-full print:max-w-paper-full',
};

/**
 * One column as wide as its paper. Everything is black on white, for any printer. With
 * `about`, every further sheet of a long paper says whose it is. Safari cannot do that:
 * there the end of the paper says it, so give it to `PaperFooter` as well.
 */
export function PaperSheet({ size, about, children }: SheetProps) {
  const paper = size ?? 'a5';
  return (
    <article
      data-paper={paper}
      className={`relative mx-auto w-full border border-line bg-surface p-4 text-paper-body text-black md:p-8 print:border-0 print:p-0 ${WIDTHS[paper]}`}
    >
      {about ? <EverySheet about={about}>{children}</EverySheet> : children}
    </article>
  );
}

/**
 * Browsers repeat only the head of a table on every sheet, so on paper all of it stands in
 * one. The first sheet has the full details: there the paper begins on top of that line.
 */
function EverySheet({ about, children }: { about: About; children: ReactNode }) {
  const { patient, paper } = about;
  return (
    <table role="presentation" className="block w-full print:table print:table-fixed">
      <thead aria-hidden="true" className="hidden print:table-header-group">
        <tr>
          <td>
            <div className="h-8 text-paper-small">
              <div className="flex gap-4 border-b border-paper-line pb-1 whitespace-nowrap">
                <span className="truncate font-semibold">{patient.name}</span>
                <span>{patient.uhid}</span>
                <span className="ml-auto">{paper}</span>
              </div>
            </div>
          </td>
        </tr>
      </thead>
      <tbody className="block print:table-row-group">
        <tr className="block print:table-row">
          <td className="block print:table-cell">
            <div className="bg-surface print:relative print:-mt-8 print:print-exact">
              {children}
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** Beside the service and not below it, so that a stay of some days fits on one sheet. */
export function PaperDay({ children }: { children: string }) {
  return (
    <>
      {/* The small sheet often has the day on a line of its own, which must not be set in. */}
      <span className="quarter:pr-1"> </span>
      <span className="ml-1 inline-block text-paper-small text-paper-quiet quarter:ml-0">
        {children}
      </span>
    </>
  );
}

/** Who gives this paper, with the numbers the law asks for, and what the paper is. */
export function SellerHeader({ seller, title }: { seller: Seller; title: string }) {
  const numbers = [
    seller.registrationNo && `Reg. no. ${seller.registrationNo}`,
    seller.gstin && `GSTIN ${seller.gstin}`,
    seller.drugLicenceNo && `Drug licence no. ${seller.drugLicenceNo}`,
  ].filter((number) => number !== null && number !== '');
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 border-b-2 border-black pb-4">
      <div className="min-w-0 flex-1 basis-60 wrap-break-word">
        <p className="text-paper-title font-bold">{seller.name}</p>
        {seller.address && <p className="whitespace-pre-line">{seller.address}</p>}
        {seller.phone && <p>Phone {seller.phone}</p>}
        {numbers.map((number) => (
          <p key={number} className="text-paper-small text-paper-quiet">
            {number}
          </p>
        ))}
      </div>
      <h2 className="text-paper-strong font-bold">{title}</h2>
    </header>
  );
}

type Fact = { label: string; value: ReactNode };

/** Pairs such as "Bill no." and its number, in two columns. Empty ones are left out. */
export function Facts({ facts }: { facts: (Fact | null | false)[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 py-4">
      {facts.map(
        (fact) =>
          fact && (
            <div key={fact.label} className="min-w-0">
              <dt className="text-paper-small text-paper-quiet">{fact.label}</dt>
              <dd className="font-semibold wrap-break-word">
                {typeof fact.value === 'string' ? (
                  <WholeNumbers>{fact.value}</WholeNumbers>
                ) : (
                  fact.value
                )}
              </dd>
            </div>
          )
      )}
    </dl>
  );
}

export function patientFacts(patient: PatientSummary): Fact[] {
  return [
    { label: 'Patient', value: patient.name },
    { label: 'Patient ID', value: patient.uhid },
    { label: 'Age and sex', value: ageAndSex(patient) },
  ];
}

/** Never alone on the last sheet: what stands before it goes there with it. */
export function PaperFooter({
  by,
  seller,
  about,
}: {
  by: string;
  seller: Seller;
  about?: About;
}) {
  return (
    <footer className="mt-6 flex break-before-avoid flex-wrap items-end justify-between gap-x-6 gap-y-2 border-t border-black pt-3 text-paper-small">
      <p>{by}</p>
      <p className="whitespace-pre-line">{seller.footer}</p>
      {about && (
        <p aria-hidden="true" className="w-full wrap-anywhere safari-paper">
          {about.patient.name}, {about.patient.uhid},{' '}
          <WholeNumbers>{about.paper}</WholeNumbers>
        </p>
      )}
    </footer>
  );
}
