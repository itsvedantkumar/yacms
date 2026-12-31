import type { Metadata } from 'next';
import Link from 'next/link';
import { logUnexpected } from '@/auth/action';
import { requirePermission } from '@/auth/page-access';
import { openText } from '@/auth/sealed-text';
import { PersonCell } from '@/components/avatar';
import { LinkButton, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ageAndSex } from '@/components/format';
import { Notice } from '@/components/notice';
import { Page } from '@/components/page';
import { StartButton } from '@/components/start-button';
import { getDb } from '@/db/client';
import { recentPatients } from '@/services/patient-history';
import { searchPatients } from '@/services/patients';
import { SearchedText } from '../searched-text';

export const metadata: Metadata = { title: 'Patients' };

/** `searchPatients` returns no more than this. */
const SEARCH_LIMIT = 20;

/**
 * `?s=` is what was searched for, sealed by `openSearch`. `?q=` had it readable before
 * that, and is still in old bookmarks.
 */
type Props = { searchParams: Promise<{ s?: string | string[]; q?: string | string[] }> };

/** What the search box in the top bar finds; without a search, the newest patients. */
export default async function PatientsPage({ searchParams }: Props) {
  const actor = await requirePermission('patient.read');
  const { s, q } = await searchParams;
  const text = await openText(s);
  // Else the newest patients would pass for the result.
  const isLost = !text && Boolean(s || q);
  const db = await getDb();
  const patients = text
    ? await searchPatients(db, actor, text).catch((error: unknown) => {
        // Next.js would log the error whole, and with it the name searched for.
        logUnexpected(error, 'patients');
        throw new Error('The patient search failed');
      })
    : await recentPatients(db, actor);
  // Unlike the button at the top it takes along what was searched for.
  const registerHref = `/patients/new?s=${s}`;
  return (
    <Page
      title="Patients"
      actions={
        <>
          <StartButton actor={actor} href="/opd/new" />
          <StartButton actor={actor} href="/patients/new" isMain />
        </>
      }
    >
      <SearchedText text={text} />
      {isLost && (
        <Notice>
          This link is too old to show its search. Please search again at the top.
        </Notice>
      )}
      <DataTable
        title={
          patients.length === 0
            ? undefined
            : text
              ? `Matching “${text}”`
              : 'Recently registered'
        }
        caption="Patients"
        rows={patients}
        rowKey={(patient) => patient.id}
        rowHref={(patient) => `/patients/${patient.id}`}
        empty={
          text ? (
            <EmptyState
              title={`No patient found for “${text}”`}
              action={
                <LinkButton href={registerHref} variant="primary" icon="register">
                  Register new patient
                </LinkButton>
              }
            >
              Check the spelling, or search by phone number or patient ID.
            </EmptyState>
          ) : (
            <EmptyState title="No patients registered yet">
              The first one is added with “Register” at the top.
            </EmptyState>
          )
        }
        columns={[
          {
            header: 'Name',
            cell: (patient) => (
              <PersonCell
                id={patient.id}
                name={patient.name}
                // On a phone in place of the other columns.
                below={
                  <span className="wide:hidden">
                    {[patient.uhid, ageAndSex(patient), patient.phone]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                }
              />
            ),
          },
          {
            header: 'Patient ID',
            className: 'phone:hidden',
            cell: ({ uhid }) => (
              <span className="whitespace-nowrap tabular-nums">{uhid}</span>
            ),
          },
          {
            header: 'Age and sex',
            className: 'phone:hidden',
            cell: (patient) => (
              <span className="whitespace-nowrap">{ageAndSex(patient)}</span>
            ),
          },
          {
            header: 'Phone',
            className: 'phone:hidden',
            cell: ({ phone }) =>
              phone && <span className="whitespace-nowrap tabular-nums">{phone}</span>,
          },
        ]}
        more={
          text && (
            <p className="py-2 text-quiet">
              {patients.length === SEARCH_LIMIT &&
                `These are the first ${SEARCH_LIMIT} by name. Type more of the name to see fewer. `}
              Not in this list?{' '}
              <Link href={registerHref} className={linkClass}>
                Register new patient
              </Link>
            </p>
          )
        }
      />
    </Page>
  );
}
