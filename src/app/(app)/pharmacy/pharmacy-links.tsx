import { type Actor, can } from '@/auth/permissions';
import { StartButton } from '@/components/start-button';
import { Tabs } from '@/components/tabs';
import { mainJob, ROUTES } from '../nav';

const LINKS = [
  { href: '/pharmacy', label: 'Alerts' },
  { href: '/pharmacy/medicines', label: 'Medicines', also: '/pharmacy/deliveries' },
  { href: '/pharmacy/bills', label: 'Bills' },
  { href: '/pharmacy/h1-register', label: 'H1 register' },
] as const;

/**
 * The tabs of the pharmacy, for `Page tabs`. The sale screen goes without them. The front
 * desk sees only the bills, so it gets no tabs.
 */
export function PharmacyLinks({ actor }: { actor: Actor }) {
  const links = LINKS.filter(({ href }) => can(actor, ROUTES[href]));
  return links.length > 1 && <Tabs label="Pharmacy" links={links} />;
}

/** The buttons of every list of the pharmacy. */
export function PharmacyButtons({ actor }: { actor: Actor }) {
  return (
    <>
      <StartButton
        actor={actor}
        href="/pharmacy/stock-in"
        // Where only the owner makes bills.
        isMain={mainJob(actor)?.href === '/pharmacy/stock-in'}
      />
      <StartButton actor={actor} href="/pharmacy/sale/new" isMain />
    </>
  );
}
