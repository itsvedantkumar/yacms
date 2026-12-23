import type { ReactNode } from 'react';
import { ClinicName } from '@/components/clinic-name';
import { DemoBanner } from '@/components/demo-banner';
import { Panel } from '@/components/panel';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <DemoBanner />
      <main className="m-auto w-full max-w-md px-4 py-8">
        <ClinicName />
        <Panel>{children}</Panel>
      </main>
    </div>
  );
}
