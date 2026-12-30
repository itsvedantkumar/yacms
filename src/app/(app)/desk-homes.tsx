import { Split } from '@/components/split';
import { StartButton } from '@/components/start-button';
import { StatCards } from '@/components/stat';
import { StatusBadge } from '@/components/status-badge';
import { countUnits, formatExpiry } from '@/domain/stock';
import { labWorklist } from '@/services/lab';
import { expiringSoon, lowStock } from '@/services/stock';
import { type Home, HomePage, ownCollection, ShortList } from './home-parts';
import { LabStatusBadge } from './lab/lab-status-badge';

export const PharmacyHome: Home = async ({ db, actor }) => {
  const [low, expiring, collected] = await Promise.all([
    lowStock(db, actor),
    expiringSoon(db, actor),
    ownCollection({ db, actor }),
  ]);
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
          },
          {
            href: '/pharmacy',
            value: expiring.length,
            label: 'Expired or expiring',
            icon: 'warning',
          },
          collected,
        ]}
      />
      <Split
        mode="stack"
        pane={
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
        }
      >
        <ShortList
          title="Running low"
          seeAll="/pharmacy"
          empty="Nothing is running low."
          rows={low.map((medicine) => ({
            key: medicine.id,
            href: `/pharmacy/medicines/${medicine.id}`,
            name: medicine.name,
            end:
              medicine.inStock > 0 ? (
                countUnits(medicine.inStock, medicine.unit)
              ) : (
                <StatusBadge tone="bad">Out of stock</StatusBadge>
              ),
          }))}
        />
      </Split>
    </HomePage>
  );
};

export const LabHome: Home = async ({ db, actor }) => {
  const [jobs, collected] = await Promise.all([
    labWorklist(db, actor),
    ownCollection({ db, actor }),
  ]);
  const toTake = jobs.filter((job) => job.labStatus === 'sample_pending').length;
  return (
    <HomePage
      actor={actor}
      actions={<StartButton actor={actor} href="/lab/bill/new" isMain />}
    >
      <StatCards
        label="Today"
        stats={[
          { href: '/lab', value: toTake, label: 'Samples to take', icon: 'lab' },
          {
            href: '/lab',
            value: jobs.length - toTake,
            label: 'Reports to finish',
            icon: 'reports',
          },
          collected,
        ]}
      />
      <ShortList
        title="Waiting now"
        seeAll="/lab"
        empty="Nothing is waiting."
        rows={jobs.map((job) => ({
          key: job.id,
          href: `/bills/${job.id}`,
          name: job.patient.name,
          below: job.tests.join(', '),
          end: <LabStatusBadge status={job.labStatus} />,
        }))}
      />
    </HomePage>
  );
};
