import Link from 'next/link';
import type { Actor } from '@/auth/permissions';
import { MODE_LABELS } from '@/components/format';
import { type Db, getDb } from '@/db/client';
import { formatINR } from '@/domain/money';
import {
  admittedNow,
  collectedToday,
  pendingPaise,
  visitsToday,
} from '@/services/home-numbers';
import { labWorklist } from '@/services/lab';
import { expiringSoon, lowStock } from '@/services/stock';
import type { ROUTES } from './nav';

type Fact = {
  /** The list with what the number counts. */
  href: keyof typeof ROUTES;
  value: number | string;
  label: string;
  detail?: string[];
};

/** What this desk should know now, below the job buttons. */
export async function HomeNumbers({ actor }: { actor: Actor }) {
  const facts = await FACTS[actor.role](await getDb(), actor);
  return (
    <ul aria-label="Today" className="grid grid-cols-2 gap-2 md:flex md:gap-3">
      {facts.map(({ href, value, label, detail }) => (
        <li key={label} className="md:flex-1">
          <Link
            href={href}
            className="group flex h-full flex-col rounded-[10px] px-4 py-3 hover:bg-tint md:px-5"
          >
            <span className="text-[24px]/8 font-[650] tabular-nums md:text-[28px]/9">
              {value}
            </span>
            <span className="text-small text-quiet underline decoration-line underline-offset-[3px] group-hover:decoration-current">
              {label}
            </span>
            <span className="flex flex-wrap gap-x-3 text-small text-quiet tabular-nums">
              {detail?.map((part) => (
                <span key={part}>{part}</span>
              ))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const FACTS: Record<Actor['role'], (db: Db, actor: Actor) => Promise<Fact[]>> = {
  front_desk: async (db, actor) => {
    const [visits, admitted, collected] = await Promise.all([
      visitsToday(db, actor),
      admittedNow(db, actor),
      ownCollection(db, actor),
    ]);
    return [
      { href: '/opd', value: visits.booked, label: 'OPD visits today' },
      { href: '/opd', value: visits.notCollected, label: 'Fees not collected' },
      { href: '/ipd', value: admitted, label: 'Admitted now' },
      collected,
    ];
  },
  pharmacy: async (db, actor) => {
    const [low, expiring, collected] = await Promise.all([
      lowStock(db, actor),
      expiringSoon(db, actor),
      ownCollection(db, actor),
    ]);
    return [
      { href: '/pharmacy', value: low.length, label: 'Medicines running low' },
      { href: '/pharmacy', value: expiring.length, label: 'Batches expiring soon' },
      collected,
    ];
  },
  lab: async (db, actor) => {
    const [jobs, collected] = await Promise.all([
      labWorklist(db, actor),
      ownCollection(db, actor),
    ]);
    const toTake = jobs.filter((job) => job.labStatus === 'sample_pending').length;
    return [
      { href: '/lab', value: toTake, label: 'Samples to take' },
      { href: '/lab', value: jobs.length - toTake, label: 'Reports to finish' },
      collected,
    ];
  },
  owner: async (db, actor) => {
    const [collected, visits, admitted, pending] = await Promise.all([
      collectedToday(db, actor),
      visitsToday(db, actor),
      admittedNow(db, actor),
      pendingPaise(db, actor),
    ]);
    return [
      {
        href: '/reports/day-end',
        value: formatINR(collected.reduce((sum, { paise }) => sum + paise, 0)),
        label: 'Collected today',
        detail: collected.map(
          ({ mode, paise }) => `${MODE_LABELS[mode]} ${formatINR(paise)}`
        ),
      },
      { href: '/dues', value: formatINR(pending), label: 'Pending payments' },
      { href: '/opd', value: visits.booked, label: 'OPD visits today' },
      { href: '/ipd', value: admitted, label: 'Admitted now' },
    ];
  },
};

async function ownCollection(db: Db, actor: Actor): Promise<Fact> {
  const collected = await collectedToday(db, actor);
  return {
    href: '/reports/day-end',
    value: formatINR(collected.reduce((sum, { paise }) => sum + paise, 0)),
    label: 'You collected today',
  };
}
