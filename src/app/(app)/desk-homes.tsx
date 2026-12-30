import Link from 'next/link';
import { PersonCell } from '@/components/avatar';
import { linkButtonClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { ageAndSex, formatDateTime, formatDay } from '@/components/format';
import { StartButton } from '@/components/start-button';
import { StatCards } from '@/components/stat';
import { StatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { countUnits, formatExpiry } from '@/domain/stock';
import { type LabJob, labWorklist } from '@/services/lab';
import { expiringSoon, lowStock } from '@/services/stock';
import { type Home, HomePage, ownCollection, SHORT, ShortList } from './home-parts';
import { LabStatusBadge } from './lab/lab-status-badge';

export const PharmacyHome: Home = async ({ db, actor }) => {
  const [low, expiring, collected] = await Promise.all([
    lowStock(db, actor),
    expiringSoon(db, actor),
    ownCollection({ db, actor }),
  ]);
  const outOfStock = low.filter(({ inStock }) => inStock <= 0).length;
  const expired = expiring.filter(({ isExpired }) => isExpired).length;
  return (
    <HomePage
      actor={actor}
      actions={
        <>
          <StartButton actor={actor} href="/pharmacy/stock-in" />
          <StartButton actor={actor} href="/pharmacy/sale/new" isMain />
        </>
      }
    >
      <StatCards
        label="Today"
        stats={[
          {
            href: '/pharmacy',
            value: low.length,
            label: 'Medicines running low',
            icon: 'pharmacy',
            look: 'filled',
            note: `${outOfStock || 'None'} out of stock`,
          },
          {
            href: '/pharmacy',
            value: expiring.length,
            label: 'Expired or expiring',
            icon: 'warning',
            note: expired === 0 ? 'None expired yet' : `${expired} already expired`,
          },
          collected,
        ]}
      />
      {/* Two halves: the desk needs both lists alike. */}
      <div className="grid gap-gap md:grid-cols-2 print:block">
        <ShortList
          title="Running low"
          seeAll="/pharmacy"
          empty="Nothing is running low."
          rows={low.map((medicine) => ({
            key: medicine.id,
            href: `/pharmacy/medicines/${medicine.id}`,
            name: medicine.name,
            below: `Low at ${countUnits(medicine.reorderLevel, medicine.unit)}`,
            end:
              medicine.inStock > 0 ? (
                countUnits(medicine.inStock, medicine.unit)
              ) : (
                <StatusBadge tone="bad">Out of stock</StatusBadge>
              ),
          }))}
        />
        <ShortList
          title="Expired or expiring soon"
          seeAll="/pharmacy"
          empty="Nothing expires in the next 90 days."
          rows={expiring.map((batch) => ({
            key: batch.id,
            href: `/pharmacy/medicines/${batch.medicineId}`,
            name: batch.medicineName,
            below: `Batch ${batch.batchNo}`,
            end: batch.isExpired ? (
              <StatusBadge tone="bad">Expired</StatusBadge>
            ) : (
              formatExpiry(batch.expiry)
            ),
          }))}
        />
      </div>
    </HomePage>
  );
};

/** How long the first of these jobs has waited; the list has the oldest first. */
function oldestLine([oldest]: LabJob[]): string {
  if (!oldest) return 'None waiting';
  const day = istDate(oldest.createdAt);
  return day === istDate() ? 'All from today' : `The oldest from ${formatDay(day)}`;
}

export const LabHome: Home = async ({ db, actor }) => {
  const [jobs, collected] = await Promise.all([
    labWorklist(db, actor),
    ownCollection({ db, actor }),
  ]);
  const toTake = jobs.filter((job) => job.labStatus === 'sample_pending');
  const toFinish = jobs.filter((job) => job.labStatus === 'sample_taken');
  return (
    <HomePage
      actor={actor}
      actions={<StartButton actor={actor} href="/lab/bill/new" isMain />}
    >
      <StatCards
        label="Today"
        stats={[
          {
            href: '/lab',
            value: toTake.length,
            label: 'Samples to take',
            icon: 'lab',
            look: 'filled',
            note: oldestLine(toTake),
          },
          {
            href: '/lab',
            value: toFinish.length,
            label: 'Reports to finish',
            icon: 'reports',
            note: oldestLine(toFinish),
          },
          collected,
        ]}
      />
      <DataTable
        title="Waiting now"
        note={jobs.length > 0 && 'The oldest is first'}
        caption="Waiting now"
        rows={jobs.slice(0, SHORT)}
        rowKey={({ id }) => id}
        rowHref={({ id }) => `/bills/${id}`}
        empty={<p className="text-quiet">Nothing is waiting.</p>}
        more={
          <Link href="/lab" className={linkButtonClass}>
            See all<span className="sr-only">: Waiting now</span>
          </Link>
        }
        columns={[
          {
            header: 'Patient',
            cell: ({ patient }) => (
              <PersonCell
                id={patient.id}
                name={patient.name}
                below={ageAndSex(patient)}
              />
            ),
          },
          { header: 'Tests', isLong: true, cell: ({ tests }) => tests.join(', ') },
          {
            header: 'Billed',
            // A tablet has no room for it beside the names.
            className: 'md:max-xl:hidden',
            cell: ({ createdAt }) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatDateTime(createdAt)}
              </span>
            ),
          },
          {
            header: 'Status',
            cell: ({ labStatus }) => <LabStatusBadge status={labStatus} />,
          },
        ]}
      />
    </HomePage>
  );
};
