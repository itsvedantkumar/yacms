import type { Metadata } from 'next';
import Link from 'next/link';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { type Actor, can } from '@/auth/permissions';
import { LinkButton, linkButtonClass } from '@/components/button';
import { ageAndSex, formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { WelcomeButton } from '@/components/patients/message-buttons';
import { Split } from '@/components/split';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { appUrl } from '@/domain/app-url';
import { istDate } from '@/domain/dates';
import { isPublicDemo } from '@/domain/demo';
import { formatINR } from '@/domain/money';
import { squareCode } from '@/domain/square-code';
import { listBills } from '@/services/bills';
import {
  type AdmissionRow,
  patientAdmissions,
  patientBalance,
  patientVisits,
} from '@/services/patient-history';
import { getPatient, mayWelcome, type Patient } from '@/services/patients';
import { patientPrescriptions } from '@/services/photos';
import { AddPrescription } from './add-prescription';
import { History } from './history';

export const metadata: Metadata = { title: 'Patient' };

const SHORT = 5;
const ALL = 1000;

type Props = {
  params: Promise<{ id: string }>;
  /** `add=prescription` comes from the code that a phone reads. */
  searchParams: Promise<{ all?: string; add?: string }>;
};

export default async function PatientPage({ params, searchParams }: Props) {
  const actor = await requirePermission('patient.read');
  const patientId = idParam((await params).id);
  const { all, add } = await searchParams;
  const shown = all ? ALL : SHORT;
  const db = await getDb();
  const patient = await orNotFound(getPatient(db, actor, patientId));
  // One more than is shown tells whether there are older ones.
  const page = { patientId, limit: shown + 1 };
  const [balancePaise, admissions, bills, visits, prescriptions] = await Promise.all([
    patientBalance(db, actor, patientId),
    patientAdmissions(db, actor, patientId),
    listBills(db, actor, page),
    can(actor, 'appointment.manage') ? patientVisits(db, actor, page) : [],
    patientPrescriptions(db, actor, patientId),
  ]);
  const stay = admissions.find((admission) => admission.status === 'admitted');
  return (
    <Page
      title={patient.name}
      badge={stay && <StatusBadge tone="good">Admitted now</StatusBadge>}
      subtitle={
        <span className="tabular-nums">{`${patient.uhid}, ${ageAndSex(patient)}`}</span>
      }
      back={{ href: '/patients', label: 'Back to patients' }}
      // Above the history and not in the pane, which on a phone comes after all of it.
      filters={
        <Balance actor={actor} balancePaise={balancePaise} isAdmitted={Boolean(stay)} />
      }
      actions={
        <>
          <Jobs actor={actor} patientId={patientId} stay={stay} />
          {mayWelcome(actor, patient) && <WelcomeButton patientId={patientId} />}
        </>
      }
      flush
    >
      <Split
        mode="stack"
        pane={<Details patient={patient} canEdit={can(actor, 'patient.update')} />}
      >
        <History
          actor={actor}
          patientId={patientId}
          visits={visits}
          prescriptions={prescriptions}
          addPrescription={
            <AddPrescription
              patient={{ id: patientId, name: patient.name, uhid: patient.uhid }}
              today={istDate()}
              photos={prescriptions.length}
              // Only an address: whoever opens it has to sign in.
              code={
                isPublicDemo()
                  ? null
                  : squareCode(`${appUrl()}/patients/${patientId}?add=prescription`)
              }
              opensAtOnce={add === 'prescription'}
            />
          }
          bills={bills}
          admissions={admissions}
          shown={shown}
        />
      </Split>
    </Page>
  );
}

function Balance({
  actor,
  balancePaise,
  isAdmitted,
}: {
  actor: Actor;
  balancePaise: number;
  isAdmitted: boolean;
}) {
  const label = balancePaise < 0 ? 'Refund due' : 'Balance due';
  return (
    <div className="flex max-w-sm flex-col justify-center md:min-h-control">
      <p className="flex items-baseline gap-2">
        <span className="text-quiet">{label}</span>
        <span className="text-title font-semibold tabular-nums">
          {formatINR(Math.abs(balancePaise))}
        </span>
      </p>
      {(actor.role === 'pharmacy' || actor.role === 'lab') && (
        <p className="text-small text-quiet">On {actor.role} bills only.</p>
      )}
      {isAdmitted && (
        <p className="text-small text-quiet">
          The current stay is billed at discharge and is not in this amount.
        </p>
      )}
    </div>
  );
}

/** What this desk does next for the patient; the first is what it does all day. */
function Jobs({
  actor,
  patientId,
  stay,
}: {
  actor: Actor;
  patientId: number;
  stay: AdmissionRow | undefined;
}) {
  const jobs = [
    can(actor, 'appointment.manage') && {
      href: `/opd/new?patient=${patientId}`,
      label: 'New visit',
    },
    can(actor, 'admission.manage') &&
      (stay
        ? { href: `/ipd/${stay.id}`, label: 'Open IPD stay' }
        : { href: `/ipd/new?patient=${patientId}`, label: 'Admit' }),
    can(actor, 'bill.create.pharmacy') && {
      href: `/pharmacy/sale/new?patient=${patientId}`,
      label: 'New sale',
    },
    can(actor, 'bill.create.lab') && {
      href: `/lab/bill/new?patient=${patientId}`,
      label: 'New lab bill',
    },
    can(actor, 'statement.read') && {
      href: `/statement/${patientId}`,
      label: 'Statement',
    },
  ].filter((job) => job !== false);
  return jobs.map(({ href, label }, i) => (
    <LinkButton key={href} href={href} variant={i === 0 ? 'primary' : 'secondary'}>
      {label}
    </LinkButton>
  ));
}

function Details({ patient, canEdit }: { patient: Patient; canEdit: boolean }) {
  const facts = [
    // The title of the page cuts off a long name.
    { label: 'Name', value: patient.name },
    { label: 'Patient ID', value: patient.uhid },
    { label: 'Age and sex', value: ageAndSex(patient) },
    !patient.dobEstimated && { label: 'Date of birth', value: formatDay(patient.dob) },
    { label: 'Phone number', value: patient.phone ?? 'Not given' },
    patient.guardianName && { label: "Guardian's name", value: patient.guardianName },
    patient.address && { label: 'Address', value: patient.address },
  ].filter((fact) => !!fact);
  return (
    <Panel title="Details">
      <dl className="grid grid-cols-auto-wide gap-x-6 gap-y-2">
        {facts.map(({ label, value }) => (
          <div key={label} className="contents">
            <dt className="text-quiet">{label}</dt>
            <dd className="wrap-anywhere tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {canEdit && (
        <Link href={`/patients/${patient.id}/edit`} className={`mt-2 ${linkButtonClass}`}>
          Edit details
        </Link>
      )}
    </Panel>
  );
}
