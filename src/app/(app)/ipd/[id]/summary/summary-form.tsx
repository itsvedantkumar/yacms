'use client';

import { type ReactNode, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/button';
import { FieldGrid, SelectField, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { DISCHARGE_TYPE_LABELS } from '@/components/format';
import { Panel } from '@/components/panel';
import { Split } from '@/components/split';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { istDate } from '@/domain/dates';
import {
  type DischargeType,
  signingProblems,
  type SummaryContent,
} from '@/domain/summary';
import { SavedNote } from '../../../settings/saved-note';
import { saveDraft } from './actions';
import { GrowingField } from './growing-field';
import { type MedicineRow, MedicineRows } from './medicine-rows';
import { SignDialog, type Signer } from './sign-dialog';
import { VITAL_LABELS } from './vitals';

type Props = {
  admissionId: number;
  /** `YYYY-MM-DD` */
  admittedOn: string;
  patient: string;
  /** Null while nothing is saved. */
  revision: number | null;
  content: SummaryContent;
  /** Null for those who only write. */
  signer: Signer | null;
  needsPassword: boolean;
  /** What is known about the stay. */
  facts: ReactNode;
  /** Why it cannot be signed here, above the buttons. */
  notice: ReactNode;
};

/** The first render belongs to the version on the server; later saves only move it on. */
export function SummaryForm(props: Props) {
  const { admissionId, admittedOn, patient, signer, needsPassword, facts, notice } =
    props;
  const formRef = useRef<HTMLFormElement>(null);
  const [revision, setRevision] = useState(props.revision);
  const [typed, setTyped] = useState(props.content);
  const [rows, setRows] = useState<MedicineRow[]>(() =>
    props.content.medicines.map((medicine) => ({ ...medicine, key: crypto.randomUUID() }))
  );
  // As they were checked, which is what the errors are about.
  const [sentRows, setSentRows] = useState(rows);
  const [isSaved, setIsSaved] = useState(false);
  /** From the check before signing; null while those of the last save count. */
  const [problems, setProblems] = useState<Record<string, string> | null>(null);
  const [isSigning, setIsSigning] = useState(false);

  const input = {
    ...{ admissionId, revision, ...typed },
    medicines: rows.map(({ name, dose, when, days }) => ({ name, dose, when, days })),
  };
  const form = useForm(saveDraft, {
    getInput: () => {
      setSentRows(rows);
      setProblems(null);
      return input;
    },
    onDone: (data) => {
      setRevision(data!.revision);
      setIsSaved(true);
    },
  });
  const errors = problems ?? form.errors;

  function change(part: Partial<SummaryContent>) {
    setTyped({ ...typed, ...part });
    setIsSaved(false);
  }
  const text = (name: 'diagnosis' | 'treatment' | 'followUp') => ({
    value: typed[name],
    error: errors[name],
    onChange: ({ target }: { target: { value: string } }) =>
      change({ [name]: target.value }),
  });

  function startSigning() {
    const found = signingProblems(input, admittedOn, istDate());
    flushSync(() => {
      setSentRows(rows);
      setProblems(found);
      setIsSigning(Object.keys(found).length === 0);
    });
    formRef.current!.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }

  return (
    <>
      <form ref={formRef} onSubmit={form.onSubmit}>
        <Split
          mode="aside"
          pane={
            <div data-first>
              <Panel title="Stay">{facts}</Panel>
            </div>
          }
        >
          <Panel title="At discharge" className="space-y-5">
            <FieldGrid>
              <TextField
                label="Date of discharge"
                type="date"
                value={typed.dischargeDate ?? ''}
                onChange={({ target }) => change({ dischargeDate: target.value || null })}
                error={errors.dischargeDate}
              />
              <SelectField
                label="Discharge type"
                value={typed.dischargeType ?? ''}
                onChange={({ target }) =>
                  change({ dischargeType: target.value as DischargeType })
                }
                error={errors.dischargeType}
              >
                <option value="" disabled>
                  Choose
                </option>
                {Object.entries(DISCHARGE_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
            </FieldGrid>
            <div className="space-y-3">
              <p className="text-small text-quiet">
                Vitals: leave empty what was not measured.
              </p>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
                {VITAL_LABELS.map(({ name, label }) => (
                  <TextField
                    key={name}
                    label={label}
                    value={typed.vitals[name] ?? ''}
                    onChange={({ target }) =>
                      change({ vitals: { ...typed.vitals, [name]: target.value } })
                    }
                    error={errors[`vitals.${name}`]}
                  />
                ))}
              </div>
            </div>
          </Panel>
          <Panel title="Illness and treatment" className="space-y-5">
            <GrowingField
              label="Diagnosis"
              rows={3}
              className="min-h-22"
              {...text('diagnosis')}
            />
            <GrowingField
              label="Treatment given"
              rows={6}
              className="min-h-38"
              {...text('treatment')}
            />
          </Panel>
          <Panel title="Medicines to take home">
            <MedicineRows
              rows={rows}
              onChange={(changed) => {
                setRows(changed);
                setIsSaved(false);
              }}
              errorOf={(row, name) => {
                const index = sentRows.findIndex(({ key }) => key === row.key);
                return errors[`medicines.${index}.${name}`];
              }}
              error={errors.medicines}
            />
          </Panel>
          <Panel title="After discharge">
            <GrowingField
              label="Follow-up"
              rows={3}
              className="min-h-22"
              hint="When to come back, and what to watch for at home."
              {...text('followUp')}
            />
          </Panel>
          {notice}
          {!isSigning && <FormError state={form.state} />}
          <div className={signer ? 'grid gap-2 md:grid-cols-2' : ''}>
            <SubmitButton isPending={form.isPending} sticky>
              Save draft
            </SubmitButton>
            {signer && (
              <Button disabled={form.isPending} onClick={startSigning}>
                Sign summary
              </Button>
            )}
          </div>
          <SavedNote isShown={isSaved} sticky />
        </Split>
      </form>
      {signer && isSigning && (
        <SignDialog
          {...{ signer, patient, needsPassword, input }}
          onClose={() => setIsSigning(false)}
        />
      )}
    </>
  );
}
