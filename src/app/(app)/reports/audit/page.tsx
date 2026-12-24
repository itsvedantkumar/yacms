import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDateTime } from '@/components/format';
import { Page } from '@/components/page';
import { getDb } from '@/db/client';
import { type AuditEntry, auditTrail } from '@/services/reports';
import { backToReports } from '../report-links';
import { auditSentence } from './sentence';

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
        empty={
          <EmptyState title="Nothing here">
            Sign-ins, cancelled bills, refunds and changes show here.
          </EmptyState>
        }
        columns={[
          { header: 'What happened', cell: (entry) => <WhatHappened entry={entry} /> },
          { header: 'Who', cell: (entry) => entry.byName },
          {
            header: 'When',
            cell: (entry) => (
              <span className="md:whitespace-nowrap">{formatDateTime(entry.at)}</span>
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

function WhatHappened({ entry }: { entry: AuditEntry }) {
  const record = recordOf(entry);
  const sentence = auditSentence(entry);
  // The reason belongs to the bill, which may have been shared before it was cancelled.
  const reason = entry.action === 'share_link.create' ? null : entry.reason;
  return (
    <>
      {record ? (
        <Link href={record} className={linkClass}>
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

function recordOf({ billId, paymentId, admissionId }: AuditEntry): string | null {
  if (billId) return `/bills/${billId}`;
  if (paymentId) return `/payments/${paymentId}/print`;
  if (admissionId) return `/ipd/${admissionId}`;
  return null;
}
