import type { Metadata } from 'next';
import { AREA_WORDS, type LinkArea } from '@/assistant/areas';
import { requirePermission } from '@/auth/page-access';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type Column, DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDateTime, ROLE_LABELS } from '@/components/format';
import { Page } from '@/components/page';
import { StatusBadge, type Tone } from '@/components/status-badge';
import { getDb } from '@/db/client';
import {
  type AssistantLinkRow,
  linkPeople,
  type LinkState,
  listAssistantLinks,
} from '@/services/assistant-links';
import { photoRoom } from '@/services/photos';
import { SettingsTabs } from '../settings-tabs';
import { turnOffLink } from './actions';
import { AddLink, AddLinkButton } from './add-link-button';

export const metadata: Metadata = { title: 'Assistants' };

const STATES: Record<LinkState, [Tone, string]> = {
  working: ['good', 'Working'],
  off: ['quiet', 'Turned off'],
  expired: ['quiet', 'Expired'],
  no_access: ['warn', 'No access'],
};

const inWords = (areas: LinkArea[]) => areas.map((area) => AREA_WORDS[area]).join(', ');

const megabytes = (bytes: number) =>
  (bytes / 1_000_000).toLocaleString('en-IN', { maximumFractionDigits: 1 });

const COLUMNS: Column<AssistantLinkRow>[] = [
  {
    header: 'Assistant',
    // A long name without a space would push "Turn off" out of sight.
    cell: ({ label }) => <div className="min-w-24 wrap-anywhere">{label}</div>,
  },
  {
    header: 'For',
    cell: ({ personName, personRole }) => (
      <>
        <span className="md:whitespace-nowrap">{personName}</span>
        <div className="text-small text-quiet first-letter:uppercase">
          {ROLE_LABELS[personRole]}
        </div>
      </>
    ),
  },
  {
    header: 'Can add',
    isLong: true,
    cell: ({ areas }) =>
      areas.length > 0 && <div className="first-letter:uppercase">{inWords(areas)}</div>,
  },
  {
    header: 'Last used',
    cell: ({ lastUsedAt }) => (
      <span className="whitespace-nowrap">
        {lastUsedAt ? formatDateTime(lastUsedAt) : 'Never'}
      </span>
    ),
  },
  {
    header: 'Status',
    cell: ({ state }) => {
      const [tone, words] = STATES[state];
      return <StatusBadge tone={tone}>{words}</StatusBadge>;
    },
  },
  {
    header: 'Action',
    isHeaderHidden: true,
    // Without access it would work again as soon as the person gets that back.
    cell: ({ id, label, personName, state }) =>
      (state === 'working' || state === 'no_access') && (
        <ConfirmDialog
          trigger="Turn off"
          triggerVariant="quiet"
          // As high as a finger needs, without making the row higher.
          triggerClassName="-mx-4 -my-1.5 phone:-my-2.5"
          title={`Turn off the link ${label} of ${personName}?`}
          confirmLabel="Turn off"
          action={turnOffLink}
          input={{ linkId: id }}
        >
          <p>It stops working at once and cannot be turned on again.</p>
        </ConfirmDialog>
      ),
  },
];

export default async function AssistantsPage() {
  const actor = await requirePermission('user.manage');
  const db = await getDb();
  const [links, people, room] = await Promise.all([
    listAssistantLinks(db, actor),
    linkPeople(db, actor),
    photoRoom(db, actor),
  ]);
  const hasLinks = links.length > 0;
  return (
    <AddLink
      people={people.map(({ id, fullName, role, areas }) => ({
        ...{ id, fullName, role: ROLE_LABELS[role], canAdd: inWords(areas) },
      }))}
    >
      <Page
        title="Assistants"
        subtitle="Links that let an AI assistant add to the app"
        tabs={<SettingsTabs />}
        actions={hasLinks && <AddLinkButton />}
      >
        <DataTable
          caption="Assistant links"
          title={hasLinks ? 'Links' : undefined}
          note={`Photos kept: ${room.count}, using ${megabytes(room.usedBytes)} MB of ${megabytes(room.roomBytes)} MB`}
          more={
            <p className="max-w-form py-2 text-small text-pretty text-quiet">
              A link stops working after 30 days without use. It cannot read bills or
              payments. It learns a patient&apos;s name only when it is given their number
              with a prescription.
            </p>
          }
          columns={COLUMNS}
          rows={links}
          rowKey={({ id }) => id}
          empty={
            <EmptyState title="No links yet" action={<AddLinkButton />}>
              <p className="mx-auto max-w-form text-pretty">
                A link lets one person&apos;s AI assistant add medicines, stock, doctors,
                prices and new patients, and keep photos of suppliers&apos; bills and
                prescriptions. You send it a photo, a voice note, a video or a message,
                and it asks before it saves.
              </p>
            </EmptyState>
          }
        />
      </Page>
    </AddLink>
  );
}
