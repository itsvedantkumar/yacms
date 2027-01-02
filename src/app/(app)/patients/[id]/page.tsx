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
import { squareCode } from '@/domain/square-code';
import { listBills } from '@/services/bills';
import { listServices } from '@/services/catalog';
import { getClinicName } from '@/services/clinic-name';
import {
  type AdmissionRow,
  patientAdmissions,
  patientVisits,
} from '@/services/patient-history';
import { getPatient, mayWelcome, type Patient } from '@/services/patients';
import { payoutSplits } from '@/services/payouts';
import { patientPrescriptions } from '@/services/photos';
import { AddPrescription } from './add-prescription';
import { History, Visits } from './history';
import { OwedCard, unpaidToday } from './owed-card';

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
  const today = istDate();
  const db = await getDb();
  const patient = await orNotFound(getPatient(db, actor, patientId));
  // Also those that are not shown: what is owed may be on an old one.
  const everything = { patientId, limit: ALL };
  const [admissions, bills, visits, prescriptions] = await Promise.all([
    patientAdmissions(db, actor, patientId),
    listBills(db, actor, everything),
    can(actor, 'appointment.manage') ? patientVisits(db, actor, everything) : [],
    patientPrescriptions(db, actor, patientId),
  ]);
  const unpaid = unpaidToday(visits, today);
  const services =
    unpaid.length > 0 && can(actor, 'bill.create.opd')
      ? await listServices(db, actor, 'opd', { activeOnly: true })
      : null;
  const splits = can(actor, 'payout.enter')
    ? await payoutSplits(
        db,
        actor,
        admissions.map(({ id }) => id)
      )
    : null;
  const stay = admissions.find((admission) => admission.status === 'admitted');
  return (
    <Page
      title={patient.name}
      person={{ id: patientId, name: patient.name }}
      badge={stay && <StatusBadge tone="good">Admitted now</StatusBadge>}
      subtitle={
        <span className="flex flex-wrap gap-x-4 tabular-nums">
          <span>{`${patient.uhid}, ${ageAndSex(patient)}`}</span>
          {patient.phone && <span>{patient.phone}</span>}
        </span>
      }
      back={{ href: '/patients', label: 'Back to patients' }}
      actions={
        <>
          {mayWelcome(actor, patient) && (
            // Last on a phone, where the line that appears below it would move the others.
            <WelcomeButton patientId={patientId} className="max-lg:order-last" />
          )}
          <Jobs actor={actor} patientId={patientId} stay={stay} />
        </>
      }
    >
      <Split
        mode="aside"
        pane={
          <>
            <OwedCard
              actor={actor}
              name={patient.name}
              bills={bills}
              visits={unpaid}
              services={services}
              isAdmitted={Boolean(stay)}
            />
            <Visits patientId={patientId} visits={visits} shown={shown} />
            <Details patient={patient} canEdit={can(actor, 'patient.update')} />
          </>
        }
      >
        <History
          actor={actor}
          patientId={patientId}
          prescriptions={prescriptions}
          addPrescription={
            <AddPrescription
              patient={{ id: patientId, name: patient.name, uhid: patient.uhid }}
              today={today}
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
          visits={visits}
          bills={bills}
          admissions={admissions}
          payouts={
            splits && splits.size > 0
              ? { splits, clinicName: await getClinicName(db) }
              : null
          }
          shown={shown}
        />
      </Split>
    </Page>
  );
}

/** What this desk does next for the patient; the last is what it does all day. */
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
    can(actor, 'statement.read') && {
      href: `/statement/${patientId}`,
      label: 'Statement',
    },
    can(actor, 'bill.create.lab') && {
      href: `/lab/bill/new?patient=${patientId}`,
      label: 'New lab bill',
    },
    can(actor, 'bill.create.pharmacy') && {
      href: `/pharmacy/sale/new?patient=${patientId}`,
      label: 'New sale',
    },
    can(actor, 'admission.manage') &&
      (stay
        ? { href: `/ipd/${stay.id}`, label: 'Open IPD stay' }
        : { href: `/ipd/new?patient=${patientId}`, label: 'Admit' }),
    can(actor, 'appointment.manage') && {
      href: `/opd/new?patient=${patientId}`,
      label: 'New visit',
    },
  ].filter((job) => job !== false);
  return jobs.map(({ href, label }, i) => {
    const isMain = i === jobs.length - 1;
    return (
      <LinkButton
        key={href}
        href={href}
        variant={isMain ? 'primary' : 'secondary'}
        icon={isMain ? 'add' : undefined}
      >
        {label}
      </LinkButton>
    );
  });
}

/** What the head of the page does not say. */
function Details({ patient, canEdit }: { patient: Patient; canEdit: boolean }) {
  const facts = [
    !patient.phone && { label: 'Phone number', value: 'Not given' },
    !patient.dobEstimated && { label: 'Date of birth', value: formatDay(patient.dob) },
    patient.guardianName && { label: "Guardian's name", value: patient.guardianName },
    { label: 'Address', value: patient.address || 'Not given' },
  ].filter((fact) => !!fact);
  return (
    <Panel
      title="Details"
      actions={
        canEdit && (
          <Link href={`/patients/${patient.id}/edit`} className={linkButtonClass}>
            Edit details
          </Link>
        )
      }
    >
      <dl className="grid grid-cols-auto-wide gap-x-5 gap-y-2">
        {facts.map(({ label, value }) => (
          <div key={label} className="contents">
            <dt className="text-quiet">{label}</dt>
            <dd className="wrap-anywhere tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
