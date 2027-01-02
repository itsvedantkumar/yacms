import type { Metadata } from 'next';
import Link from 'next/link';
import { type Actor, can } from '@/auth/permissions';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { AmountLine } from '@/components/amount-line';
import { ageAndSex, formatDateTimeNarrow, formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { CollectButton } from '@/components/payments/collect-dialog';
import { RefundButton, TakeDepositButton } from '@/components/payments/money-dialogs';
import { Split } from '@/components/split';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import {
  type AdmissionView,
  getAdmission,
  type LastDay,
  lastDayCharges,
} from '@/services/admissions';
import { type BillView, getBill } from '@/services/bills';
import { listServices } from '@/services/catalog';
import { getClinicName } from '@/services/clinic-name';
import { listDoctors } from '@/services/doctors';
import { listPayoutHeads, payoutSplits } from '@/services/payouts';
import { getSummary, type SummaryView } from '@/services/summaries';
import type { PatientSummary } from '@/services/bills/views';
import { BillCard } from '../../bills/bill-pane';
import { SummaryBadge } from '../summary-badge';
import { ChargeForm } from './charge-form';
import { Charges } from './charges';
import { EditStay } from './edit-stay';
import { AccountBills, Payments } from './lists';
import { BalanceHead, MONEY_ID, MoneyLink } from './money-link';
import { Payout } from './payout';
import { RepeatCharges } from './repeat-charges';
import { StayFacts } from './stay-facts';

export const metadata: Metadata = { title: 'IPD stay' };

type Props = { params: Promise<{ id: string }> };

export default async function StayPage({ params }: Props) {
  const actor = await requirePermission('admission.manage');
  const db = await getDb();
  const view = await orNotFound(getAdmission(db, actor, idParam((await params).id)));
  const { admission, patient, finalBill } = view;
  const isOpen = admission.status === 'admitted';
  const services = isOpen
    ? await listServices(db, actor, 'ipd', { activeOnly: true })
    : [];
  const doctors = await listDoctors(db, actor);
  const last = isOpen ? await lastDayCharges(db, actor, admission.id) : null;
  const bill = finalBill && (await getBill(db, actor, finalBill.id)).bill;
  const summary = await getSummary(db, actor, admission.id);
  const payout = can(actor, 'payout.enter') && {
    split: (await payoutSplits(db, actor, [admission.id])).get(admission.id),
    heads: await listPayoutHeads(db, actor),
    clinicName: await getClinicName(db),
  };
  return (
    <Page
      title={patient.name}
      person={{ id: patient.id, name: patient.name }}
      subtitle={<PatientFacts patient={patient} />}
      badge={
        <StatusBadge tone={isOpen ? 'good' : 'quiet'}>
          {isOpen ? 'Admitted now' : 'Discharged'}
        </StatusBadge>
      }
      back={{ href: '/ipd', label: 'Back to IPD' }}
    >
      <Split
        mode="stack"
        pane={
          <>
            {bill ? (
              <FinalBill bill={bill} name={patient.name} actor={actor} />
            ) : (
              <RunningBill view={view} actor={actor} />
            )}
            {payout && (
              <Payout
                actor={actor}
                admissionId={admission.id}
                total={{
                  paise: (bill ?? view.running).totalPaise,
                  isFinal: bill !== null,
                }}
                doctors={doctors}
                {...payout}
              />
            )}
          </>
        }
      >
        <MoneyLink balancePaise={(bill ?? view).balancePaise} isOpen={isOpen} />
        <Panel
          title="Stay"
          actions={
            isOpen && (
              <EditStay
                admissionId={admission.id}
                initial={{
                  doctorId: String(admission.doctorId),
                  room: admission.room ?? '',
                  attendantName: admission.attendantName ?? '',
                  attendantPhone: admission.attendantPhone ?? '',
                }}
                // The doctor of the stay may have left the list since.
                doctors={doctors
                  .filter(({ id, isActive }) => isActive || id === admission.doctorId)
                  .map(({ id, name, speciality }) => ({ id, name, speciality }))}
              />
            )
          }
        >
          <About view={view} />
        </Panel>
        <SummaryCard summary={summary} />
        {isOpen && (
          <Panel title="Add a charge">
            <div className="flex flex-col gap-3">
              <ChargeForm
                admissionId={admission.id}
                doctorId={admission.doctorId}
                services={services.map(({ id, name, pricePaise, isDoctorFee }) => ({
                  id,
                  name,
                  pricePaise,
                  isDoctorFee,
                }))}
                doctors={doctors
                  .filter(({ isActive }) => isActive)
                  .map(({ id, name }) => ({ id, name }))}
              />
              <RepeatCharges
                admissionId={admission.id}
                last={last?.items.some(canRepeat) ? last : null}
                title={last ? repeatTitle(last.day) : ''}
              />
            </div>
          </Panel>
        )}
        <Charges view={view} />
        <AccountBills bills={view.accountBills} />
        <Payments payments={view.payments} />
      </Split>
    </Page>
  );
}

const canRepeat = ({ isAddedToday, problem }: LastDay['items'][number]) =>
  !isAddedToday && !problem;

const DAY_MS = 86_400_000;
const repeatTitle = (day: string) =>
  day === istDate(new Date(Date.now() - DAY_MS))
    ? 'Add yesterday’s charges again'
    : `Add the charges of ${formatDay(day)} again`;

/** The ID leads to the patient, with all that is known about them. */
function PatientFacts({ patient }: { patient: PatientSummary }) {
  return (
    <span className="flex flex-wrap gap-x-4 tabular-nums">
      <span>
        <Link href={`/patients/${patient.id}`} className={linkClass}>
          {patient.uhid}
        </Link>
        {`, ${ageAndSex(patient)}`}
      </span>
      <span>{patient.phone ?? 'No phone number'}</span>
    </span>
  );
}

function About({ view: { admission, doctorName } }: { view: AdmissionView }) {
  const { room, attendantName, attendantPhone, admittedAt, dischargedAt } = admission;
  const facts = [
    { label: 'Doctor', value: doctorName },
    { label: 'Room or bed', value: room },
    {
      label: 'Attendant',
      value: [attendantName, attendantPhone].filter(Boolean).join(', '),
    },
    { label: 'Admission no.', value: admission.ipNo },
    { label: 'Admitted on', value: formatDateTimeNarrow(admittedAt) },
    { label: 'Discharged on', value: dischargedAt && formatDateTimeNarrow(dischargedAt) },
    { label: 'Days admitted', value: admission.days },
  ];
  return <StayFacts facts={facts} />;
}

function SummaryCard({ summary }: { summary: SummaryView }) {
  const { admission, revision, signature } = summary;
  const isStarted = revision !== null;
  return (
    <Panel className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h2>Discharge summary</h2>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <SummaryBadge state={signature ? 'signed' : isStarted ? 'draft' : 'none'} />
          {signature && (
            <span className="min-w-0 text-quiet wrap-anywhere">
              {signature.name}, {formatDateTimeNarrow(signature.at)}
            </span>
          )}
        </p>
      </div>
      <LinkButton href={`/ipd/${admission.id}/summary`}>
        {isStarted ? 'Open summary' : 'Write summary'}
      </LinkButton>
    </Panel>
  );
}

function RunningBill({ view, actor }: { view: AdmissionView; actor: Actor }) {
  const { admission, running, accountBills, depositsPaise, balancePaise } = view;
  const target = { admissionId: admission.id };
  const accountPaise = accountBills.reduce((sum, bill) => sum + bill.totalPaise, 0);
  const chargesPaise = running.subtotalPaise - accountPaise;
  return (
    <section id={MONEY_ID} aria-label="Money" className="space-y-5">
      <BalanceHead balancePaise={balancePaise} isOpen />
      <div className="space-y-1 border-t border-line pt-4">
        {chargesPaise !== running.totalPaise && (
          <AmountLine label="Charges" paise={chargesPaise} />
        )}
        {accountPaise > 0 && (
          <AmountLine label="Pharmacy and lab bills" paise={accountPaise} />
        )}
        {running.roundOffPaise !== 0 && (
          <AmountLine label="Round off" paise={running.roundOffPaise} />
        )}
        <AmountLine label="Total so far" paise={running.totalPaise} isStrong />
        <AmountLine label="Deposits" paise={depositsPaise} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <TakeDepositButton admissionId={admission.id} />
        <LinkButton href={`/ipd/${admission.id}/discharge`}>Discharge</LinkButton>
        <LinkButton
          href={`/ipd/${admission.id}/interim`}
          icon="print"
          className="col-span-2"
        >
          Print interim bill
        </LinkButton>
        {can(actor, 'money.reverse') && depositsPaise > 0 && (
          <RefundButton
            target={target}
            label="Refund deposit"
            maxPaise={depositsPaise}
            suggestedPaise={balancePaise < 0 ? -balancePaise : depositsPaise}
            className="col-span-2"
          />
        )}
      </div>
    </section>
  );
}

function FinalBill({
  bill,
  name,
  actor,
}: {
  bill: BillView['bill'];
  name: string;
  actor: Actor;
}) {
  const canCollect = bill.balancePaise > 0 && can(actor, 'payment.take.ipd');
  return (
    <section id={MONEY_ID} aria-label="Money" className="space-y-5">
      <h2 className="mb-3">Final bill</h2>
      <BillCard bill={bill} />
      <div className="grid gap-2">
        {canCollect && (
          <CollectButton
            name={name}
            what={{ billId: bill.id, duePaise: bill.balancePaise }}
          />
        )}
        <LinkButton
          href={`/bills/${bill.id}`}
          variant={canCollect ? 'secondary' : 'primary'}
        >
          Open final bill
        </LinkButton>
      </div>
    </section>
  );
}
