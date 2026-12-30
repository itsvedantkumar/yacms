import { type Actor, can } from '@/auth/permissions';
import { Tabs } from '@/components/tabs';
import { ROUTES } from '../nav';

const LINKS = [
  { href: '/lab', label: 'Samples and reports' },
  { href: '/lab/bills', label: 'Lab bills' },
] as const;

/**
 * The tabs of the lab, for `Page tabs`. The bill form goes without them. The front desk
 * sees only the bills, so it gets no tabs.
 */
export function LabLinks({ actor }: { actor: Actor }) {
  const links = LINKS.filter(({ href }) => can(actor, ROUTES[href]));
  return links.length > 1 && <Tabs label="Lab" links={links} />;
}
