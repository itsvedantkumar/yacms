'use client';

import { useEffect, useState, useTransition } from 'react';
import type { ActionState } from '@/auth/action';
import { PersonCell } from '@/components/avatar';
import { Button } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { FormError } from '@/components/form-error';
import { ageAndSex, formatDateTime } from '@/components/format';
import { BillStatusBadge } from '@/components/status-badge';
import { useToast } from '@/components/toast';
import { sendAction } from '@/components/use-form';
import { formatINR } from '@/domain/money';
import type { LabJob } from '@/services/lab';
import { moveLabBill } from './actions';
import { LabStatusBadge } from './lab-status-badge';

const NEXT_STEP = {
  sample_pending: { status: 'sample_taken', button: 'Mark sample taken' },
  sample_taken: { status: 'report_ready', button: 'Mark report ready' },
} as const;

/** After a step the next button is where the last one was: a double click must miss it. */
const PAUSE_MS = 500;

export function Worklist({ jobs }: { jobs: LabJob[] }) {
  const [isPending, startTransition] = useTransition();
  /** The bill just clicked. Until the pause is over no other button works. */
  const [busyId, setBusyId] = useState<number | null>(null);
  const [result, setResult] = useState<ActionState>({ ok: false });
  const say = useToast();

  useEffect(() => {
    if (isPending) return;
    const timer = setTimeout(() => setBusyId(null), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [isPending]);

  function move(job: LabJob) {
    if (busyId !== null) return;
    const { status } = NEXT_STEP[job.labStatus];
    setBusyId(job.id);
    startTransition(async () => {
      const state = await sendAction(moveLabBill, { billId: job.id, status });
      startTransition(() => {
        setResult(state);
        if (!state.ok) return;
        if (status === 'sample_taken') say(`Sample taken for ${job.patient.name}.`);
        else {
          const bill = { href: `/bills/${job.id}`, label: 'Open the bill' };
          say(`Report ready for ${job.patient.name}.`, bill);
        }
      });
    });
  }

  return (
    <div className="space-y-3">
      <FormError state={result} />
      <DataTable
        caption="Lab bills waiting for a sample or a report, oldest first"
        title={jobs.length > 0 ? 'Waiting now' : undefined}
        note="The oldest is first"
        rows={jobs}
        rowKey={(job) => job.id}
        rowHref={(job) => `/bills/${job.id}`}
        empty={
          <EmptyState title="Nothing is waiting">
            A new lab bill appears here until its report is ready.
          </EmptyState>
        }
        columns={[
          {
            header: 'Patient',
            cell: ({ patient }) => (
              <PersonCell
                {...patient}
                below={
                  <>
                    <span className="whitespace-nowrap">{patient.uhid},</span>{' '}
                    <span className="inline-block">{ageAndSex(patient)}</span>
                  </>
                }
              />
            ),
          },
          {
            header: 'Tests',
            isLong: true,
            // The bill has no column of its own: the button must fit on a tablet.
            cell: ({ tests, referredBy, billNo, createdAt }) => (
              <>
                {tests.join(', ')}
                <div className="text-small text-quiet">
                  {referredBy && <div>Referred by {referredBy}</div>}
                  <span className="whitespace-nowrap">{billNo},</span>{' '}
                  <span className="inline-block">{formatDateTime(createdAt)}</span>
                </div>
              </>
            ),
          },
          {
            header: 'Status',
            cell: (job) => (
              <div className="flex flex-col items-start gap-1 phone:items-end">
                <LabStatusBadge status={job.labStatus} />
                {job.balancePaise > 0 && (
                  <span className="flex flex-wrap items-center gap-x-2 phone:justify-end">
                    <BillStatusBadge
                      bill={{ ...job, status: 'issued', onIpdAccount: false }}
                    />
                    <span className="text-small whitespace-nowrap tabular-nums">
                      {formatINR(job.balancePaise)} to pay
                    </span>
                  </span>
                )}
              </div>
            ),
          },
          {
            header: 'Next step',
            className: 'phone:items-center phone:pt-2 print:hidden',
            cell: (job) => (
              <Button
                variant="soft"
                size="little"
                className="w-full"
                aria-label={`${NEXT_STEP[job.labStatus].button}, ${job.patient.name}`}
                // Unlike `disabled` this keeps the focus on the button.
                aria-disabled={busyId !== null}
                onClick={() => move(job)}
              >
                {isPending && busyId === job.id
                  ? 'Saving…'
                  : NEXT_STEP[job.labStatus].button}
              </Button>
            ),
          },
        ]}
      />
    </div>
  );
}
