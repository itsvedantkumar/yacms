import type { ReactNode } from 'react';
import { Tabs } from '@/components/tabs';

const LINKS = [
  { href: '/settings/clinic', label: 'Clinic' },
  { href: '/settings/doctors', label: 'Doctors' },
  { href: '/settings/services', label: 'Price lists' },
  { href: '/settings/staff', label: 'Staff' },
];

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Tabs label="Settings" links={LINKS} />
      {children}
    </>
  );
}
