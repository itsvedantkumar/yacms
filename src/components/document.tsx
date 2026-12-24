import type { ReactNode } from 'react';
import type { PatientSummary, Seller } from '@/services/bills/views';
import { ageAndSex } from './format';

/** One column as wide as A5 paper. Everything is black on white, for any printer. */
export function PaperSheet({ children }: { children: ReactNode }) {
  return (
    <article
      data-paper
      className="relative mx-auto w-full max-w-paper border border-line bg-surface p-4 text-paper-body text-black md:p-8 print:border-0 print:p-0"
    >
      {children}
    </article>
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
      <h1 className="text-paper-strong font-bold tracking-normal">{title}</h1>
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
              <dd className="font-semibold wrap-break-word">{fact.value}</dd>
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

export function PaperFooter({ by, seller }: { by: string; seller: Seller }) {
  return (
    <footer className="mt-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-t border-black pt-3 text-paper-small">
      <p>{by}</p>
      <p className="whitespace-pre-line">{seller.footer}</p>
    </footer>
  );
}
