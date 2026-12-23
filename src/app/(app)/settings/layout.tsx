import type { ReactNode } from 'react';
import { SectionLinks } from '@/components/section-links';

const LINKS = [
  { href: '/settings/clinic', label: 'Clinic' },
  { href: '/settings/doctors', label: 'Doctors' },
  { href: '/settings/services', label: 'Price lists' },
  { href: '/settings/staff', label: 'Staff' },
];

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SectionLinks label="Settings" links={LINKS} />
      {children}
    </>
  );
}
