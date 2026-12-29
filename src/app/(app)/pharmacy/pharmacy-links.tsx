import { type Actor, can } from '@/auth/permissions';
import { LinkButton } from '@/components/button';
import { Tabs } from '@/components/tabs';
import { headerActions, ROUTES } from '../nav';

const LINKS = [
  { href: '/pharmacy', label: 'Alerts' },
  { href: '/pharmacy/medicines', label: 'Medicines', also: '/pharmacy/deliveries' },
  { href: '/pharmacy/bills', label: 'Bills' },
  { href: '/pharmacy/h1-register', label: 'H1 register' },
] as const;

const SALE = '/pharmacy/sale/new';
const STOCK_IN = '/pharmacy/stock-in';

/**
 * The tabs of the pharmacy, for `Page tabs`. The sale screen goes without them. The front
 * desk sees only the bills, so it gets no tabs.
 */
export function PharmacyLinks({ actor }: { actor: Actor }) {
  const links = LINKS.filter(({ href }) => can(actor, ROUTES[href]));
  return links.length > 1 && <Tabs label="Pharmacy" links={links} />;
}

/**
 * "New sale" for the pages of the pharmacy, unless the header has it already, as it has
 * for the pharmacy desk but not for the owner.
 */
export function saleButton(actor: Actor) {
  if (!can(actor, ROUTES[SALE]) || headerActions(actor).primary?.href === SALE) {
    return null;
  }
  return <LinkButton href={SALE}>New sale</LinkButton>;
}

/** "Add stock" in the same way: the header has it where only the owner makes bills. */
export function stockInButton(actor: Actor) {
  if (headerActions(actor).primary?.href === STOCK_IN) return null;
  return (
    <LinkButton href={STOCK_IN} icon="add">
      Add stock
    </LinkButton>
  );
}
