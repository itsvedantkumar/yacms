import type { Metadata } from 'next';
import type { ComponentProps } from 'react';
import Link from 'next/link';
import { type Actor, can } from '@/auth/permissions';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ageAndSex, formatDateTimeNarrow } from '@/components/format';
import { Notice } from '@/components/notice';
import { Page } from '@/components/page';
import { PrintPage } from '@/components/print-page';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { getSummary, type SummaryView } from '@/services/summaries';
import { SummaryBadge } from '../../summary-badge';
import { StayFacts } from '../stay-facts';
import { correctSummary } from './actions';
import { SummaryForm } from './summary-form';
import { SummaryPaper } from './summary-paper';

export const metadata: Metadata = { title: 'Discharge summary' };

type Props = {
  params: Promise<{ id: string }>;
  /** `version`: an earlier signed one. */
  searchParams: Promise<{ version?: string | string[] }>;
};

/** The form until a doctor has signed, then the paper. */
export default async function SummaryPage({ params, searchParams }: Props) {
  const actor = await requirePermission('summary.read');
  const admissionId = idParam((await params).id);
  const { version } = await searchParams;
  const view = await orNotFound(
    getSummary(
      await getDb(),
      actor,
      admissionId,
      version === undefined ? undefined : idParam(String(version))
    )
  );
  const { signature, replacedBy } = view;
  const frame = {
    title: 'Discharge summary',
    patientName: view.patient.name,
    back:
      actor.role === 'doctor'
        ? { href: '/', label: 'Back to Home' }
        : { href: `/ipd/${admissionId}`, label: 'Back to the stay' },
  };
  if (!signature) return <Draft view={view} actor={actor} frame={frame} />;

  const paper = <SummaryPaper view={view} signature={signature} printedBy={actor.name} />;
  // Its key makes it a new screen, which takes the focus from the form that is gone.
  if (replacedBy && !replacedBy.isSigned) {
    return (
      <Page key="replaced" {...frame}>
        <Notice>
          This version is being corrected. The{' '}
          <Link href={`/ipd/${admissionId}/summary`} className={linkClass}>
            corrected one
          </Link>{' '}
          can be printed after it is signed.
        </Notice>
        {paper}
      </Page>
    );
  }
  return (
    <PrintPage
      key="paper"
      {...frame}
      filters={<OtherVersions view={view} />}
      isPrintNext={!replacedBy}
      more={
        replacedBy ? (
          <LinkButton href={`/ipd/${admissionId}/summary`} variant="primary">
            Open version {replacedBy.version}
          </LinkButton>
        ) : (
          view.canCorrect && (
            <ConfirmDialog
              trigger="Correct summary"
              triggerVariant="secondary"
              title="Correct this summary?"
              confirmLabel="Correct summary"
              action={correctSummary}
              input={{ admissionId }}
            >
              <p>
                The signed summary is kept. The corrected one must be signed again before
                it can be printed.
              </p>
            </ConfirmDialog>
          )
        )
      }
    >
      {paper}
    </PrintPage>
  );
}

function Draft({
  view,
  actor,
  frame,
}: {
  view: SummaryView;
  actor: Actor;
  frame: Pick<ComponentProps<typeof Page>, 'title' | 'patientName' | 'back'>;
}) {
  const { admission, patient, doctor, version, revision } = view;
  return (
    <Page
      key="draft"
      {...frame}
      badge={revision !== null && <SummaryBadge state="draft" />}
    >
      {version > 1 && <OtherVersions view={view} />}
      <SummaryForm
        key={version}
        admissionId={admission.id}
        admittedOn={istDate(admission.admittedAt)}
        patient={`${patient.name}, ${patient.uhid}`}
        revision={revision}
        content={view.content}
        signer={view.signer}
        needsPassword={view.needsPassword}
        facts={
          <StayFacts
            facts={[
              {
                label: 'Patient',
                value: can(actor, 'patient.read') ? (
                  <Link href={`/patients/${patient.id}`} className={linkClass}>
                    {patient.name}
                  </Link>
                ) : (
                  <span className="font-semibold">{patient.name}</span>
                ),
              },
              { label: 'Patient ID', value: patient.uhid },
              { label: 'Age and sex', value: ageAndSex(patient) },
              { label: 'Doctor', value: doctor.name },
              { label: 'Room or bed', value: admission.room },
              { label: 'Admission no.', value: admission.ipNo },
              { label: 'Admitted on', value: formatDateTimeNarrow(admission.admittedAt) },
              {
                label: 'Discharged on',
                value:
                  admission.dischargedAt && formatDateTimeNarrow(admission.dischargedAt),
              },
            ]}
          />
        }
        notice={!view.signer && <WhoSigns view={view} actor={actor} />}
      />
    </Page>
  );
}

function WhoSigns({ view, actor }: { view: SummaryView; actor: Actor }) {
  if (actor.role === 'doctor') {
    return (
      <Notice>
        Your login is not linked to a doctor. The owner sets this in Settings, Staff.
      </Notice>
    );
  }
  // There is nothing to wait for before the first save.
  if (view.revision === null) return null;
  return (
    <Notice>
      Waiting for the doctor’s signature. It can be printed after {view.doctor.name} has
      signed.
    </Notice>
  );
}

function OtherVersions({ view }: { view: SummaryView }) {
  const { admission, version, replacedBy, earlier } = view;
  if (!replacedBy && earlier.length === 0) return null;
  return (
    // One line of it stands level with the buttons beside it.
    <ul className="grid content-center gap-1 md:min-h-control">
      {replacedBy && (
        <li>
          This is version {version}. Version {replacedBy.version} is in use now.
        </li>
      )}
      {earlier.map(({ version, name, at }) => (
        <li key={version}>
          <Link
            href={`/ipd/${admission.id}/summary?version=${version}`}
            className={linkClass}
          >
            Version {version}
          </Link>
          , signed by {name}, {formatDateTimeNarrow(at)}
        </li>
      ))}
    </ul>
  );
}
