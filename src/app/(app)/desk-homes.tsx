import { Split } from '@/components/split';
import { StatStrip } from '@/components/stat';
import { StatusBadge } from '@/components/status-badge';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { countUnits, formatExpiry } from '@/domain/stock';
import { listOpd } from '@/services/appointments';
import { admittedNow } from '@/services/home-numbers';
import { labWorklist } from '@/services/lab';
import { expiringSoon, lowStock } from '@/services/stock';
import {
  DoctorsToday,
  type Home,
  ownCollection,
  ShortList,
  visitsOf,
} from './home-parts';
import { LabStatusBadge } from './lab/lab-status-badge';

export const FrontDeskHome: Home = async ({ db, actor }) => {
  const [doctors, admitted, collected] = await Promise.all([
    listOpd(db, actor, { date: istDate() }),
    admittedNow(db, actor),
    ownCollection({ db, actor }),
  ]);
  const { booked, unpaid } = visitsOf(doctors);
  return (
    <>
      <StatStrip
        label="Today"
        stats={[
          { href: '/opd', value: booked, label: 'OPD visits today' },
          { href: '/opd', value: unpaid.length, label: 'Fees not collected' },
          { href: '/ipd', value: admitted, label: 'Admitted now' },
          collected,
        ]}
      />
      <Split
        mode="stack"
        pane={
          <ShortList
            title="Fees not collected"
            empty="No fee is waiting."
            rows={unpaid.map((visit) => ({
              key: visit.id,
              href: `/opd?visit=${visit.id}`,
              name: visit.patient.name,
              below: `${visit.doctor.name}, token ${visit.tokenNo}`,
              end: formatINR(visit.feePaise),
            }))}
          />
        }
      >
        <DoctorsToday doctors={doctors} />
      </Split>
    </>
  );
};

export const PharmacyHome: Home = async ({ db, actor }) => {
  const [low, expiring, collected] = await Promise.all([
    lowStock(db, actor),
    expiringSoon(db, actor),
    ownCollection({ db, actor }),
  ]);
  return (
    <>
      <StatStrip
        label="Today"
        stats={[
          { href: '/pharmacy', value: low.length, label: 'Medicines running low' },
          { href: '/pharmacy', value: expiring.length, label: 'Expired or expiring' },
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
              about: `Batch ${batch.batchNo}`,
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
    </>
  );
};

export const LabHome: Home = async ({ db, actor }) => {
  const [jobs, collected] = await Promise.all([
    labWorklist(db, actor),
    ownCollection({ db, actor }),
  ]);
  const toTake = jobs.filter((job) => job.labStatus === 'sample_pending').length;
  return (
    <>
      <StatStrip
        label="Today"
        stats={[
          { href: '/lab', value: toTake, label: 'Samples to take' },
          { href: '/lab', value: jobs.length - toTake, label: 'Reports to finish' },
          collected,
        ]}
      />
      <div className="page-blocks">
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
      </div>
    </>
  );
};
