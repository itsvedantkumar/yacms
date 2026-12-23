import type { Metadata } from 'next';
import Link from 'next/link';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { type Actor, can } from '@/auth/permissions';
import { LinkButton, linkButtonClass } from '@/components/button';
import { ageAndSex, formatDay } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { Panel } from '@/components/panel';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { formatINR } from '@/domain/money';
import { listBills } from '@/services/bills';
import {
  type AdmissionRow,
  patientAdmissions,
  patientBalance,
  patientVisits,
} from '@/services/patient-history';
import { getPatient, type Patient } from '@/services/patients';
import { History } from './history';

export const metadata: Metadata = { title: 'Patient' };

const SHORT = 5;
const ALL = 1000;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ all?: string }>;
};

export default async function PatientPage({ params, searchParams }: Props) {
  const actor = await requirePermission('patient.read');
  const patientId = idParam((await params).id);
  const shown = (await searchParams).all ? ALL : SHORT;
  const db = await getDb();
  const patient = await orNotFound(getPatient(db, actor, patientId));
  // One more than is shown tells whether there are older ones.
  const page = { patientId, limit: shown + 1 };
  const [balancePaise, admissions, bills, visits] = await Promise.all([
    patientBalance(db, actor, patientId),
    patientAdmissions(db, actor, patientId),
    listBills(db, actor, page),
    can(actor, 'appointment.manage') ? patientVisits(db, actor, page) : [],
  ]);
  const stay = admissions.find((admission) => admission.status === 'admitted');
  return (
    <>
      <PageHeader
        title={patient.name}
        badge={stay && <StatusBadge tone="warn">Admitted now</StatusBadge>}
        subtitle={
          <span className="tabular-nums">{`${patient.uhid}, ${ageAndSex(patient)}`}</span>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5">
        <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 md:gap-5 lg:order-last lg:grid-cols-1">
          <Panel className="space-y-5">
            <Balance actor={actor} balancePaise={balancePaise} isAdmitted={!!stay} />
            <Jobs actor={actor} patientId={patientId} stay={stay} />
          </Panel>
          <Details patient={patient} canEdit={can(actor, 'patient.update')} />
        </div>
        <History
          actor={actor}
          patientId={patientId}
          visits={visits}
          bills={bills}
          admissions={admissions}
          shown={shown}
        />
      </div>
    </>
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
  const seesAll = can(actor, 'statement.read');
  return (
    <div>
      <p className="flex justify-between gap-4 text-[19px]/7 font-[650] tabular-nums">
        <span>{label}</span> <span>{formatINR(Math.abs(balancePaise))}</span>
      </p>
      {!seesAll && (
        <p className="text-small text-quiet">
          On {actor.role === 'pharmacy' ? 'pharmacy' : 'lab'} bills only.
        </p>
      )}
      {isAdmitted && (
        <p className="text-small text-quiet">
          The current stay is billed at discharge and is not in this amount.
        </p>
      )}
    </div>
  );
}

/** What this desk does next for the patient; the first is the main button. */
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
      label: 'New OPD visit',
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
  return (
    <div className="grid gap-2">
      {jobs.map(({ href, label }, i) => (
        <LinkButton key={href} href={href} variant={i === 0 ? 'primary' : 'secondary'}>
          {label}
        </LinkButton>
      ))}
    </div>
  );
}

function Details({ patient, canEdit }: { patient: Patient; canEdit: boolean }) {
  const facts = [
    { label: 'Phone number', value: patient.phone ?? 'Not given' },
    !patient.dobEstimated && { label: 'Date of birth', value: formatDay(patient.dob) },
    patient.guardianName && { label: "Guardian's name", value: patient.guardianName },
    patient.address && { label: 'Address', value: patient.address },
  ].filter((fact) => !!fact);
  return (
    <Panel title="Details">
      <dl className="grid gap-3">
        {facts.map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="text-small text-quiet">{label}</dt>
            <dd className="wrap-break-word tabular-nums">{value}</dd>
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
