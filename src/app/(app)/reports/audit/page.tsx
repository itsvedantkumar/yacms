import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { DataTable, rowLinkClass } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDateTime } from '@/components/format';
import { Page } from '@/components/page';
import { WholeNumbers } from '@/components/whole-numbers';
import { getDb } from '@/db/client';
import { type AuditEntry, auditTrail } from '@/services/reports';
import { backToReports } from '../report-links';
import { auditHref, auditReason, auditSentence } from './sentence';

export const metadata: Metadata = { title: 'Audit log' };

type Props = { searchParams: Promise<{ page?: string | string[] }> };

export default async function AuditPage({ searchParams }: Props) {
  const actor = await requirePermission('audit.read');
  const { page: asked } = await searchParams;
  const page =
    typeof asked === 'string' && /^[1-9]\d{0,5}$/.test(asked) ? Number(asked) : 1;
  const { entries, hasMore } = await auditTrail(await getDb(), actor, { page });
  return (
    <Page title="Audit log" subtitle="Who did what, newest first" back={backToReports}>
      <DataTable
        caption="Audit log"
        rows={entries}
        rowKey={(entry) => entry.id}
        // The record it is about, where that has a page.
        opensDialog={(entry) => auditHref(entry) !== null}
        empty={
          <EmptyState title="Nothing here">
            Sign-ins, cancelled bills, refunds, deliveries and changes show here.
          </EmptyState>
        }
        columns={[
          { header: 'What happened', cell: (entry) => <WhatHappened entry={entry} /> },
          { header: 'Who', cell: (entry) => entry.byName && <Who entry={entry} /> },
          {
            header: 'When',
            cell: (entry) => (
              <span className="wide:whitespace-nowrap">{formatDateTime(entry.at)}</span>
            ),
          },
        ]}
      />
      {(page > 1 || hasMore) && (
        <nav aria-label="Pages" className="flex items-center gap-4 print:hidden">
          {page > 1 && (
            <LinkButton href={`/reports/audit?page=${page - 1}`}>Newer</LinkButton>
          )}
          <span className="text-quiet">Page {page}</span>
          {hasMore && (
            <LinkButton href={`/reports/audit?page=${page + 1}`}>Older</LinkButton>
          )}
        </nav>
      )}
    </Page>
  );
}

function Who({ entry: { byName, viaLink } }: { entry: AuditEntry }) {
  return (
    <>
      {byName}
      {viaLink && (
        <div className="text-small font-normal text-quiet">
          through the assistant link {viaLink}
        </div>
      )}
    </>
  );
}

function WhatHappened({ entry }: { entry: AuditEntry }) {
  const record = auditHref(entry);
  const sentence = <WholeNumbers>{auditSentence(entry)}</WholeNumbers>;
  const reason = auditReason(entry);
  return (
    <>
      {record ? (
        <Link href={record} className={rowLinkClass}>
          {sentence}
        </Link>
      ) : (
        sentence
      )}
      {reason && (
        <div className="text-small font-normal text-quiet">Reason: {reason}</div>
      )}
    </>
  );
}
