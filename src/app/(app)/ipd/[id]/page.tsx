import type { Metadata } from 'next';
import Link from 'next/link';
import { type Actor, can } from '@/auth/permissions';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { ageAndSex, formatDateTime, formatDay } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { Panel } from '@/components/panel';
import { RefundButton, TakePaymentButton } from '@/components/payments/money-dialogs';
import { BillStatusBadge, StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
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
import { EditStay } from './edit-stay';
import { AccountBills, Charges, Payments } from './lists';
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
    <>
      <PageHeader
        title={patient.name}
        badge={
          <StatusBadge tone={isOpen ? 'good' : 'quiet'}>
            {isOpen ? 'Admitted' : 'Discharged'}
          </StatusBadge>
        }
        subtitle={`Admission ${admission.ipNo}, ${formatDateTime(admission.admittedAt)}`}
      />
      {/* On a phone the money comes between the form and the long lists. */}
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_320px] md:grid-rows-[auto_auto_1fr] md:gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Panel>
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
        </Panel>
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
        <Panel className="space-y-5 md:col-start-2 md:row-span-3 md:row-start-1">
          {finalBill ? (
            <FinalBill bill={finalBill} />
          ) : (
            <RunningBill view={view} actor={actor} />
          )}
        </Panel>
        <div className="grid min-w-0 gap-6">
          <Charges view={view} />
          <AccountBills bills={view.accountBills} />
          <Payments payments={view.payments} />
        </div>
      </div>
    </>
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
  const { room, attendantName, attendantPhone, dischargedAt } = admission;
  const attendant = [attendantName, attendantPhone].filter(Boolean).join(', ');
  const facts = [
    { label: 'Doctor', value: doctorName },
    { label: 'Room or bed', value: room },
    { label: 'Days admitted', value: admission.days },
    { label: 'Discharged on', value: dischargedAt && formatDateTime(dischargedAt) },
    { label: 'Attendant', value: attendant },
  ].filter(({ value }) => value);
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3">
      <div className="min-w-0">
        <dt className="text-small text-quiet">Patient</dt>
        <dd>
          <Link href={`/patients/${patient.id}`} className={linkClass}>
            {patient.uhid}
          </Link>
          , {[ageAndSex(patient), patient.phone].filter(Boolean).join(', ')}
        </dd>
      </div>
      {facts.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-small text-quiet">{label}</dt>
          <dd className="wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RunningBill({ view, actor }: { view: AdmissionView; actor: Actor }) {
  const { admission, running, accountBills, depositsPaise, balancePaise } = view;
  const target = { admissionId: admission.id };
  const accountPaise = accountBills.reduce((sum, bill) => sum + bill.totalPaise, 0);
  return (
    <>
      <div className="grid gap-1">
        <AmountLine label="Charges" paise={running.subtotalPaise - accountPaise} />
        {accountPaise > 0 && (
          <AmountLine label="Pharmacy and lab bills" paise={accountPaise} />
        )}
        {running.roundOffPaise !== 0 && (
          <AmountLine label="Round off" paise={running.roundOffPaise} />
        )}
        <AmountLine label="Total so far" paise={running.totalPaise} isStrong />
        <div className="mt-2 grid gap-1 border-t border-line pt-3">
          <AmountLine label="Deposits" paise={depositsPaise} />
          <AmountLine
            label={balancePaise < 0 ? 'Deposit left' : 'Balance due'}
            paise={Math.abs(balancePaise)}
            isStrong
          />
        </div>
      </div>
      <div className="grid gap-2">
        <TakePaymentButton target={target} label="Take deposit" variant="secondary" />
        <LinkButton href={`/ipd/${admission.id}/interim`}>Print interim bill</LinkButton>
        <LinkButton href={`/ipd/${admission.id}/discharge`}>Discharge</LinkButton>
      </div>
      {can(actor, 'money.reverse') && depositsPaise > 0 && (
        <div className="grid border-t border-line pt-5">
          <RefundButton
            target={target}
            label="Refund deposit"
            maxPaise={depositsPaise}
            suggestedPaise={balancePaise < 0 ? -balancePaise : depositsPaise}
          />
        </div>
      )}
    </>
  );
}

function FinalBill({ bill }: { bill: NonNullable<AdmissionView['finalBill']> }) {
  return (
    <>
      <div className="grid gap-1">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2>Final bill</h2>
          <BillStatusBadge bill={bill} />
        </div>
        <AmountLine label="Total" paise={bill.totalPaise} />
        <AmountLine label="Paid" paise={bill.paidPaise} />
        <AmountLine
          label={bill.balancePaise < 0 ? 'Refund due' : 'Balance due'}
          paise={Math.abs(bill.balancePaise)}
          isStrong
        />
      </div>
      <LinkButton href={`/bills/${bill.id}`} variant="primary" className="w-full">
        Open final bill
      </LinkButton>
    </>
  );
}
