import type { ReactNode } from 'react';
import type { PatientSummary, Seller } from '@/services/bills/views';
import { ageAndSex } from './format';

/** One column as wide as A5 paper. Everything is black on white, for any printer. */
export function PaperSheet({ children }: { children: ReactNode }) {
  return (
    <article className="relative mx-auto w-full max-w-[148mm] border border-line bg-white p-4 text-[14px]/5 text-black md:p-8 print:max-w-[148mm] print:border-0 print:p-0">
      {children}
    </article>
  );
}

/** Who gives this paper: name, address and the numbers the law asks for. */
export function SellerHeader({ seller, title }: { seller: Seller; title: string }) {
  const numbers = [
    seller.registrationNo && `Reg. no. ${seller.registrationNo}`,
    seller.gstin && `GSTIN ${seller.gstin}`,
    seller.drugLicenceNo && `Drug licence no. ${seller.drugLicenceNo}`,
  ].filter((number) => number !== null && number !== '');
  return (
    <header className="border-b-2 border-black pb-3 text-center">
      <p className="text-[20px]/7 font-bold">{seller.name}</p>
      {seller.address && <p className="whitespace-pre-line">{seller.address}</p>}
      {seller.phone && <p>Phone {seller.phone}</p>}
      {numbers.map((number) => (
        <p key={number}>{number}</p>
      ))}
      <h1 className="mt-3 text-[16px]/6 font-bold tracking-normal md:text-[16px]/6">
        {title}
      </h1>
    </header>
  );
}

type Fact = { label: string; value: ReactNode };

/** Pairs such as "Bill no." and its number, in two columns. Empty ones are left out. */
export function Facts({ facts }: { facts: (Fact | null | false)[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-b border-black py-3">
      {facts.map(
        (fact) =>
          fact && (
            <div key={fact.label} className="min-w-0">
              <dt className="text-[12px]/4 text-neutral-700">{fact.label}</dt>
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
    <footer className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-t border-black pt-3">
      <p>{by}</p>
      <p className="whitespace-pre-line">{seller.footer}</p>
    </footer>
  );
}
