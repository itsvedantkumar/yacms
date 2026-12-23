import { type Actor, can } from '@/auth/permissions';
import { SectionLinks } from '@/components/section-links';
import { ROUTES } from '../nav';

const LINKS = [
  { href: '/pharmacy', label: 'Alerts' },
  { href: '/pharmacy/medicines', label: 'Medicines' },
  { href: '/pharmacy/bills', label: 'Bills' },
  { href: '/pharmacy/h1-register', label: 'H1 register' },
] as const;

/**
 * The tabs of the pharmacy. Not in a `layout.tsx`, because the sale screen goes without
 * them. The front desk sees only the bills, so it gets no tabs.
 */
export function PharmacyLinks({ actor }: { actor: Actor }) {
  const links = LINKS.filter(({ href }) => can(actor, ROUTES[href]));
  return links.length > 1 && <SectionLinks label="Pharmacy" links={links} />;
}
