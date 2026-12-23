import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { PageHeader } from '@/components/page-header';

export const metadata: Metadata = { title: 'Reports' };

const REPORTS = [
  {
    href: '/reports/day-end',
    title: 'Day-end collection',
    text: 'Money taken by each staff member, bills made, discounts and cancelled bills',
  },
  {
    href: '/reports/doctors',
    title: 'Doctor collection',
    text: "What each doctor billed, the doctor's share and the clinic's share",
  },
  {
    href: '/dues',
    title: 'Pending payments',
    text: 'Bills that are not fully paid, oldest first',
  },
  {
    href: '/pharmacy/h1-register',
    title: 'H1 register',
    text: 'Sales of Schedule H1 medicines',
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
    <>
      <PageHeader title="Reports" />
      <nav aria-label="Reports" className="grid gap-2 md:grid-cols-2 md:gap-3">
        {REPORTS.map(({ href, title, text }) => (
          <Link
            key={href}
            href={href}
            className="rounded-[10px] border border-edge bg-white px-4 py-3 hover:border-accent md:px-5 md:py-4"
          >
            <span className="block text-[18px]/[26px] font-[650]">{title}</span>
            <span className="text-small text-quiet">{text}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
