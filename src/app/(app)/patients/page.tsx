import type { Metadata } from 'next';
import Link from 'next/link';
import { logUnexpected } from '@/auth/action';
import { requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { ageAndSex } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { getDb } from '@/db/client';
import { recentPatients } from '@/services/patient-history';
import { type Patient, searchPatients } from '@/services/patients';

export const metadata: Metadata = { title: 'Patients' };

/** `searchPatients` returns no more than this. */
const SEARCH_LIMIT = 20;

type Props = { searchParams: Promise<{ q?: string | string[] }> };

/** What the search box in the top bar finds; without a search, the newest patients. */
export default async function PatientsPage({ searchParams }: Props) {
  const actor = await requirePermission('patient.read');
  const { q } = await searchParams;
  const text = typeof q === 'string' ? q.trim() : '';
  const db = await getDb();
  const patients = text
    ? await searchPatients(db, actor, text).catch((error: unknown) => {
        // Next.js would log the error whole, and with it the name searched for.
        logUnexpected(error, 'patients');
        throw new Error('The patient search failed');
      })
    : await recentPatients(db, actor);
  const register = (
    <LinkButton
      href={text ? `/patients/new?q=${encodeURIComponent(text)}` : '/patients/new'}
      variant={patients.length === 0 ? 'primary' : 'secondary'}
    >
      Register new patient
    </LinkButton>
  );
  if (patients.length === 0) {
    return (
      <>
        <PageHeader title="Patients" />
        <EmptyState
          title={text ? `No patient found for “${text}”` : 'No patients registered yet'}
        >
          {text && (
            <p className="mb-5">
              Check the spelling, or search by phone number or patient ID.
            </p>
          )}
          {register}
        </EmptyState>
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={text ? `Patients matching “${text}”` : 'Recently registered'}
        subtitle={
          text && patients.length === SEARCH_LIMIT
            ? `The first ${SEARCH_LIMIT} by name. Type more of the name to see fewer.`
            : undefined
        }
      >
        {register}
      </PageHeader>
      <PatientList patients={patients} />
    </>
  );
}

/** The whole row opens the patient. */
function PatientList({ patients }: { patients: Patient[] }) {
  return (
    <ul className="overflow-hidden rounded-[10px] border border-line bg-white">
      {patients.map((patient) => (
        <li key={patient.id} className="border-t border-line first:border-t-0">
          <Link
            href={`/patients/${patient.id}`}
            className="flex flex-wrap items-baseline gap-x-4 px-4 py-3 tabular-nums -outline-offset-3 hover:bg-tint md:grid md:grid-cols-[minmax(0,1fr)_8rem_8rem_8rem] md:gap-x-6"
          >
            <span className="min-w-0 font-semibold wrap-break-word max-md:basis-full">
              {patient.name}
            </span>
            {[patient.uhid, ageAndSex(patient), patient.phone].map((fact, i) => (
              <span key={i} className="text-quiet max-md:text-small">
                {fact}
              </span>
            ))}
          </Link>
        </li>
      ))}
    </ul>
  );
}
