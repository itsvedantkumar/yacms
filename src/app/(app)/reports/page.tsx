import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { Icon, type IconName } from '@/components/icon';
import { Page } from '@/components/page';

export const metadata: Metadata = { title: 'Reports' };

const REPORTS: { href: string; icon: IconName; title: string; text: string }[] = [
  {
    href: '/reports/day-end',
    icon: 'money',
    title: 'Day-end collection',
    text: 'Money taken by each staff member, bills made, discounts and cancelled bills',
  },
  {
    href: '/reports/doctors',
    icon: 'opd',
    title: "Doctors' share",
    text: "What each doctor billed, paid or not, the doctor's share and the clinic's share",
  },
  {
    href: '/reports/audit',
    icon: 'search',
    title: 'Audit log',
    text: 'Who signed in, cancelled, refunded or changed something',
  },
];

export default async function ReportsPage() {
  await requirePermission('report.all');
  return (
    <Page title="Reports">
      <nav aria-label="Reports">
        <ul className="grid gap-gap md:grid-cols-3">
          {REPORTS.map(({ href, icon, title, text }) => (
            <li key={href} className="grid min-w-0">
              <Link
                href={href}
                className="flex card gap-4 p-gutter hover:border-line-strong md:flex-col"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-tint text-accent">
                  <Icon name={icon} />
                </span>
                <span className="min-w-0">
                  <span className="block text-title font-semibold">{title}</span>
                  <span className="mt-1 block text-quiet">{text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </Page>
  );
}
