import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { Icon } from '@/components/icon';
import { Page } from '@/components/page';

export const metadata: Metadata = { title: 'Reports' };

const REPORTS = [
  {
    href: '/reports/day-end',
    title: 'Day-end collection',
    text: 'Money taken by each staff member, bills made, discounts and cancelled bills',
  },
  {
    href: '/reports/doctors',
    title: "Doctors' share",
    text: "What each doctor billed, paid or not, the doctor's share and the clinic's share",
  },
  {
    href: '/reports/audit',
    title: 'Audit log',
    text: 'Who signed in, cancelled, refunded or changed something',
  },
];

export default async function ReportsPage() {
  await requirePermission('report.all');
  return (
    <Page title="Reports" flush>
      <nav aria-label="Reports">
        <ul>
          {REPORTS.map(({ href, title, text }) => (
            <li key={href} className="border-b border-line">
              <Link
                href={href}
                className="flex items-center gap-4 px-gutter py-4 -outline-offset-2 hover:bg-page"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{title}</span>
                  <span className="text-quiet">{text}</span>
                </span>
                <span className="text-quiet">
                  <Icon name="chevron" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </Page>
  );
}
