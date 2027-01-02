import { Tabs } from '@/components/tabs';

const LINKS = [
  { href: '/settings/clinic', label: 'Clinic' },
  { href: '/settings/doctors', label: 'Doctors' },
  { href: '/settings/services', label: 'Price lists' },
  { href: '/settings/payout-heads', label: 'Payout heads' },
  { href: '/settings/staff', label: 'Staff' },
  { href: '/settings/assistants', label: 'Assistants' },
];

/** The `tabs` of every settings page. */
export function SettingsTabs() {
  return <Tabs label="Settings" links={LINKS} />;
}
