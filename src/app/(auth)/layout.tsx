import type { ReactNode } from 'react';
import { CardPage } from '@/components/card-page';
import { ClinicName } from '@/components/clinic-name';
import { DemoBanner } from '@/components/demo-banner';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <CardPage banner={<DemoBanner />} brand={<ClinicName />}>
      {children}
    </CardPage>
  );
}
