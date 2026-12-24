import type { Metadata } from 'next';
import Link from 'next/link';
import { type Actor, can } from '@/auth/permissions';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { ageAndSex, formatDateTime, formatDay } from '@/components/format';
import { Icon } from '@/components/icon';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { RefundButton, TakePaymentButton } from '@/components/payments/money-dialogs';
import { Split } from '@/components/split';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import {
  type AdmissionView,
  getAdmission,
  type LastDay,
  lastDayCharges,
} from '@/services/admissions';
import { listServices } from '@/services/catalog';
import { listDoctors } from '@/services/doctors';
import { AmountLine } from './amount-line';
import { ChargeForm } from './charge-form';
import { Charges } from './charges';
import { EditStay } from './edit-stay';
import { AccountBills, Payments } from './lists';
import { RepeatCharges } from './repeat-charges';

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
  const doctors = isOpen ? await listDoctors(db, actor) : [];
  const last = isOpen ? await lastDayCharges(db, actor, admission.id) : null;
  return (
    <Page
      title={patient.name}
      badge={
        <StatusBadge tone={isOpen ? 'good' : 'quiet'}>
          {isOpen ? 'Admitted' : 'Discharged'}
        </StatusBadge>
      }
      back={{ href: '/ipd', label: 'Back to admitted patients' }}
      flush
    >
      <Split
        mode="stack"
        pane={
          finalBill ? (
            <FinalBill bill={finalBill} />
          ) : (
            <RunningBill view={view} actor={actor} />
          )
        }
      >
        <div>
          <About view={view} />
          {isOpen && (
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
          )}
        </div>
        <MoneyLink balancePaise={(finalBill ?? view).balancePaise} isOpen={isOpen} />
        {isOpen && (
          <Panel title="Add a charge">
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

function About({ view: { admission, patient, doctorName } }: { view: AdmissionView }) {
  const { room, attendantName, attendantPhone, admittedAt, dischargedAt } = admission;
  const facts = [
    {
      // The title of the page cuts off a long name.
      label: 'Patient',
      value: (
        <Link href={`/patients/${patient.id}`} className={linkClass}>
          {patient.name}
        </Link>
      ),
    },
    { label: 'Patient ID', value: patient.uhid },
    { label: 'Age and sex', value: ageAndSex(patient) },
    { label: 'Phone', value: patient.phone },
    { label: 'Doctor', value: doctorName },
    { label: 'Room or bed', value: room },
    {
      label: 'Attendant',
      value: [attendantName, attendantPhone].filter(Boolean).join(', '),
    },
    { label: 'Admission no.', value: admission.ipNo },
    { label: 'Admitted on', value: formatDateTime(admittedAt) },
    { label: 'Discharged on', value: dischargedAt && formatDateTime(dischargedAt) },
    { label: 'Days admitted', value: admission.days },
  ].filter(({ value }) => value);
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 tabular-nums md:grid-cols-3">
      {facts.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-small text-quiet">{label}</dt>
          <dd className="wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const MONEY_ID = 'money';
const balanceLabel = (paise: number, isOpen: boolean) =>
  paise >= 0 ? 'Balance due' : isOpen ? 'Deposit left' : 'Refund due';

/** Where the money stands below the long lists, this says how much and goes there. */
function MoneyLink({ balancePaise, isOpen }: { balancePaise: number; isOpen: boolean }) {
  return (
    <a
      href={`#${MONEY_ID}`}
      className="hidden min-h-control items-center gap-2 rounded-md border border-line bg-page px-3 font-semibold tabular-nums hover:bg-tint stacked:flex"
    >
      {balanceLabel(balancePaise, isOpen)}{' '}
      <span className="ml-auto">{formatINR(Math.abs(balancePaise))}</span>
      <span className="rotate-90 text-quiet">
        <Icon name="chevron" />
      </span>
    </a>
  );
}

function RunningBill({ view, actor }: { view: AdmissionView; actor: Actor }) {
  const { admission, running, accountBills, depositsPaise, balancePaise } = view;
  const target = { admissionId: admission.id };
  const accountPaise = accountBills.reduce((sum, bill) => sum + bill.totalPaise, 0);
  const chargesPaise = running.subtotalPaise - accountPaise;
  return (
    <section id={MONEY_ID} aria-label="Money" className="space-y-5">
      <Panel className="space-y-1">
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
        <AmountLine
          label={balanceLabel(balancePaise, true)}
          paise={Math.abs(balancePaise)}
          isResult
        />
      </Panel>
      <div className="grid grid-cols-2 gap-2">
        <TakePaymentButton target={target} label="Take deposit" variant="secondary" />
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

function FinalBill({ bill }: { bill: NonNullable<AdmissionView['finalBill']> }) {
  return (
    <section id={MONEY_ID} aria-label="Money" className="space-y-5">
      <Panel className="space-y-1">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2>Final bill</h2>
          <BillStatusBadge bill={bill} />
        </div>
        <AmountLine label="Total" paise={bill.totalPaise} />
        <AmountLine label="Paid" paise={bill.paidPaise} />
        <AmountLine
          label={balanceLabel(bill.balancePaise, false)}
          paise={Math.abs(bill.balancePaise)}
          isResult
        />
      </Panel>
      <LinkButton href={`/bills/${bill.id}`} variant="primary" className="w-full">
        Open final bill
      </LinkButton>
    </section>
  );
}
