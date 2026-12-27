'use client';

import { type FormEvent, useEffect, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { FormError } from '@/components/form-error';
import { formatDay, formatTime } from '@/components/format';
import { OldBalance } from '@/components/old-balance';
import { Panel } from '@/components/panel';
import type { PatientHit } from '@/components/patients/patient-hit';
import { PatientPicker } from '@/components/patients/patient-picker';
import { Split } from '@/components/split';
import { SubmitButton } from '@/components/submit-button';
import { isTypingElsewhere } from '@/components/use-early-input';
import { sendAction, useForm } from '@/components/use-form';
import { formatINR } from '@/domain/money';
import type { BookableDoctor, FollowUpWindow } from '@/services/appointments';
import type { Service } from '@/services/catalog';
import { bookThisVisit, checkFollowUp } from '../actions';
import { shortDay } from '../day-label';
import { FeeFields, useVisitFee } from '../fee-fields';
import { useRefreshAfterRefusal } from '../use-refresh-after-refusal';
import { VISIT_TYPE_LABELS } from '../visit-facts';
import { defaultSitting, onlyDoctorOn } from './sittings';
import { DayAndSitting } from './day-and-sitting';

type Props = {
  today: string;
  /** Makes a booking sent twice harmless, as `requestId` does for a bill. */
  openedAt: string;
  doctors: BookableDoctor[];
  services: Service[];
  /** Has `bill.create.opd`. Without it the visit is only booked, and the owner takes the fee. */
  mayCollect: boolean;
  initial?: { patient: PatientHit; followUps: FollowUpWindow[] };
};
type VisitType = 'new' | 'follow_up';

export function VisitForm({
  today,
  doctors,
  services,
  mayCollect,
  initial,
  ...props
}: Props) {
  // A later refresh of the page brings a new time, but it is still the same form.
  const [openedAt] = useState(props.openedAt);
  const [patient, setPatient] = useState(initial?.patient ?? null);
  const followUp = useFollowUps(initial?.followUps ?? []);

  // What was chosen; null leaves it to the suggestion worked out below.
  const [doctorChoice, setDoctorChoice] = useState<number | null>(null);
  const [dateChoice, setDateChoice] = useState(today);
  const [sittingChoice, setSittingChoice] = useState<number | null>(null);
  const [typeChoice, setTypeChoice] = useState<VisitType | null>(null);
  const [collectChoice, setCollectChoice] = useState<boolean | null>(null);

  // The form can stay open past midnight.
  const date = dateChoice < today ? today : dateChoice;
  const doctor =
    doctorChoice === null
      ? onlyDoctorOn(doctors, date)
      : doctors.find(({ id }) => id === doctorChoice);
  const sitting = doctor && defaultSitting(doctor, date, sittingChoice);
  const earlier = followUp.windows.findLast(
    (window) =>
      window.doctorId === doctor?.id && window.firstDay <= date && date <= window.lastDay
  );
  const visitType = typeChoice ?? (earlier ? 'follow_up' : 'new');
  // Until the answer is there, only a choice says which visit it is, and what it costs.
  const isTypeKnown = typeChoice !== null || patient === null || !followUp.isChecking;

  const fee = useVisitFee(
    services,
    {
      label: VISIT_TYPE_LABELS[visitType],
      paise: doctor
        ? visitType === 'new'
          ? doctor.newFeePaise
          : doctor.followUpFeePaise
        : 0,
    },
    doctor?.id
  );
  const isFree = doctor !== undefined && fee.bill.totalPaise === 0;
  const withFee =
    mayCollect && (isFree || (collectChoice ?? (date === today || fee.lines.length > 0)));

  const isBookOnly = useRef(false);
  const form = useForm(bookThisVisit, {
    getInput: () => ({
      patientId: patient?.id,
      sittingId: sitting?.id,
      date,
      visitType,
      openedAt,
      withFee: withFee && !isBookOnly.current,
      ...fee.input,
    }),
  });
  useRefreshAfterRefusal(form.state);
  const startRef = useFocusOnDoctor(initial !== undefined);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const { submitter } = event.nativeEvent as SubmitEvent;
    isBookOnly.current = (submitter as HTMLButtonElement | null)?.value === 'book-only';
    // If it turns out to be full, nobody is moved to another sitting without a choice.
    if (sitting) setSittingChoice(sitting.id);
    form.onSubmit(event);
  }
  function choosePatient(next: PatientHit | null) {
    setPatient(next);
    setTypeChoice(null);
    followUp.check(next);
  }
  function chooseDoctor(id: string) {
    setDoctorChoice(Number(id));
    setSittingChoice(null);
    setTypeChoice(null);
  }
  function chooseDate(next: string) {
    setDateChoice(next);
    setSittingChoice(null);
    setTypeChoice(null);
    setCollectChoice(null);
  }

  const { errors, isPending } = form;
  return (
    <form onSubmit={onSubmit}>
      <Split
        mode="stack"
        pane={
          <>
            {doctor && sitting ? (
              <div className="tabular-nums">
                <p className="text-number font-semibold">Token {sitting.nextToken}</p>
                <p className="text-quiet">
                  {doctor.name}, {shortDay(date, today)}, {formatTime(sitting.startTime)}
                </p>
              </div>
            ) : (
              <p className="text-quiet">
                {doctor ? 'Choose a sitting.' : 'Choose a doctor and a sitting.'}
              </p>
            )}
            {sitting &&
              (!isTypeKnown ? (
                <p className="text-quiet">Looking up earlier visits…</p>
              ) : mayCollect ? (
                <FeeFields fee={fee} errors={errors} isCollected={withFee} />
              ) : (
                !isFree && <p className="text-quiet">The owner takes the fee.</p>
              ))}
            <FormError state={form.state} />
            <div data-pane-foot className="grid gap-2">
              <SubmitButton
                sticky
                isPending={isPending || !isTypeKnown}
                pendingLabel={isPending ? 'Saving…' : 'One moment…'}
                // Only while the boxes for them are there, above.
                payments={sitting && isTypeKnown && withFee ? fee.input.payments : []}
              >
                {isFree || !mayCollect
                  ? 'Book visit'
                  : withFee
                    ? 'Book and collect fee'
                    : 'Book only'}
              </SubmitButton>
              {mayCollect &&
                !isFree &&
                (withFee ? (
                  <Button
                    key="book-only"
                    type="submit"
                    value="book-only"
                    disabled={isPending || !isTypeKnown}
                  >
                    Book only
                  </Button>
                ) : (
                  // Its own key: turned into the submit button above during the click,
                  // the same button would send the form.
                  <Button
                    key="collect"
                    disabled={isPending}
                    onClick={() => setCollectChoice(true)}
                  >
                    Collect the fee now
                  </Button>
                ))}
            </div>
          </>
        }
      >
        <Panel className="space-y-5">
          <PatientPicker
            value={patient}
            onChange={choosePatient}
            error={errors.patientId}
            autoFocus
          />
          {patient && <OldBalance key={patient.id} patientId={patient.id} />}
        </Panel>
        <Panel className="space-y-5">
          <div ref={startRef}>
            <ChoiceCards
              legend="Doctor"
              selectOnPhone
              columns={2}
              choices={doctors.map(({ id, name, speciality, sittings }) => {
                const own = sittings.filter((other) => other.date === date);
                const isAway =
                  own.length > 0 && own.every(({ closed }) => closed === 'away');
                const note = isAway
                  ? 'away'
                  : date === today
                    ? 'not today'
                    : 'not this day';
                const isIn = own.length > 0 && !isAway;
                return {
                  value: String(id),
                  label: name,
                  end: isIn ? speciality : `${speciality}, ${note}`,
                };
              })}
              value={doctor ? String(doctor.id) : null}
              onChange={chooseDoctor}
              error={doctor ? undefined : errors.sittingId && 'Choose the doctor.'}
            />
          </div>
          <DayAndSitting
            today={today}
            date={date}
            onDate={chooseDate}
            doctors={doctors}
            doctor={doctor}
            sittingId={sitting?.id ?? null}
            onSitting={setSittingChoice}
            errors={errors}
          />
          {doctor && (
            <div>
              <ChoiceCards
                legend="Visit type"
                columns={2}
                choices={[
                  {
                    value: 'new',
                    label: VISIT_TYPE_LABELS.new,
                    end: formatINR(doctor.newFeePaise),
                  },
                  {
                    value: 'follow_up',
                    label: VISIT_TYPE_LABELS.follow_up,
                    end: formatINR(doctor.followUpFeePaise),
                  },
                ]}
                value={isTypeKnown ? visitType : null}
                onChange={setTypeChoice}
              />
              <p role="status" className="mt-2 text-small text-quiet empty:hidden">
                {followUp.message ??
                  (earlier &&
                    `Seen on ${formatDay(earlier.firstDay)}. Follow-up until ${formatDay(earlier.lastDay)}.`)}
              </p>
            </div>
          )}
        </Panel>
      </Split>
    </form>
  );
}

/** Asks the server on which days this patient's visit is a follow-up. */
function useFollowUps(initial: FollowUpWindow[]) {
  const [windows, setWindows] = useState(initial);
  const [message, setMessage] = useState<string>();
  const [isChecking, startChecking] = useTransition();
  const askedFor = useRef<number>(undefined);

  function check(patient: PatientHit | null) {
    askedFor.current = patient?.id;
    setWindows([]);
    setMessage(undefined);
    if (!patient) return;
    startChecking(async () => {
      const { data } = await sendAction(checkFollowUp, { patientId: patient.id });
      if (askedFor.current !== patient.id) return;
      setWindows(data ?? []);
      if (!data) setMessage('Could not look up earlier visits. Choose the visit type.');
    });
  }
  return { windows, message, isChecking, check };
}

/** With the patient already there, the doctor is the first thing to choose. */
function useFocusOnDoctor(hasPatient: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasPatient || isTypingElsewhere(ref.current)) return;
    ref.current!.querySelector('input')?.focus();
  }, [hasPatient]);
  return ref;
}
