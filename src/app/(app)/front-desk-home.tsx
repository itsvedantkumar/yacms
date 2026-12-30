import { can } from '@/auth/permissions';
import { StartButton } from '@/components/start-button';
import { Split } from '@/components/split';
import { StatCards } from '@/components/stat';
import { istDate } from '@/domain/dates';
import { listOpd } from '@/services/appointments';
import { listServices } from '@/services/catalog';
import { admittedNow } from '@/services/home-numbers';
import { dues } from '@/services/patient-history';
import { sittingLine } from './greeting';
import {
  admittedCard,
  DoctorsToday,
  feesCard,
  type Home,
  HomePage,
  ownCollection,
  PendingPayments,
  SHORT,
  visitsOf,
} from './home-parts';
import { tokenGroups } from './opd/token-groups';
import { TodaysTokens } from './todays-tokens';

/** The queue and its money: who is next at each doctor, and whose fee is to be collected. */
export const FrontDeskHome: Home = async ({ db, actor }) => {
  const today = istDate();
  const mayBill = can(actor, 'bill.create.opd');
  const [doctors, admitted, collected, oldest, services] = await Promise.all([
    listOpd(db, actor, { date: today }),
    admittedNow(db, actor),
    ownCollection({ db, actor }),
    dues(db, actor, { before: today, limit: SHORT }),
    mayBill ? listServices(db, actor, 'opd', { activeOnly: true }) : null,
  ]);
  const day = visitsOf(doctors);
  const groups = tokenGroups(doctors).map((group) => ({
    ...group,
    visits: group.visits.filter(({ status }) => status === 'booked'),
  }));
  return (
    <HomePage
      actor={actor}
      line={sittingLine(day.sitting)}
      actions={
        <>
          <StartButton actor={actor} href="/patients/new" />
          <StartButton actor={actor} href="/opd/new" isMain />
        </>
      }
    >
      <StatCards
        label="Today"
        stats={[
          {
            href: '/opd',
            label: 'OPD visits today',
            icon: 'opd',
            look: 'filled',
            value: day.booked,
            meter: day.places === 0 ? undefined : day.booked / day.places,
            note: `${day.booked} of ${day.places} tokens given`,
          },
          feesCard(day, '/?unpaid=1'),
          collected,
          admittedCard(admitted),
        ]}
      />
      <Split
        mode="aside"
        pane={
          <>
            <DoctorsToday doctors={doctors} />
            <PendingPayments bills={oldest} />
          </>
        }
      >
        <TodaysTokens
          doctors={doctors.map(({ id, name }) => ({ id, name }))}
          groups={groups}
          services={services}
          mayTake={can(actor, 'payment.take.opd')}
        />
      </Split>
    </HomePage>
  );
};
