import { type Actor, can } from '@/auth/permissions';
import { LinkButton } from '@/components/button';
import { Tabs } from '@/components/tabs';
import { headerActions, ROUTES } from '../nav';

const LINKS = [
  { href: '/lab', label: 'Samples and reports' },
  { href: '/lab/bills', label: 'Lab bills' },
] as const;

const NEW_BILL = '/lab/bill/new';

/**
 * The tabs of the lab, for `Page tabs`. The bill form goes without them. The front desk
 * sees only the bills, so it gets no tabs.
 */
export function LabLinks({ actor }: { actor: Actor }) {
  const links = LINKS.filter(({ href }) => can(actor, ROUTES[href]));
  return links.length > 1 && <Tabs label="Lab" links={links} />;
}

/**
 * "New lab bill" for the pages of the lab, unless the header has it already, as it has
 * for the lab desk but not for the owner.
 */
export function labBillButton(actor: Actor) {
  if (!can(actor, ROUTES[NEW_BILL]) || headerActions(actor).primary?.href === NEW_BILL) {
    return null;
  }
  return <LinkButton href={NEW_BILL}>New lab bill</LinkButton>;
}
