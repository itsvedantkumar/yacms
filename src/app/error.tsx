'use client';

import { Brand } from '@/components/brand';
import { CardPage } from '@/components/card-page';
import { ErrorMessage } from '@/components/error-page';
import { clinicConfig } from '../../clinic.config';

export default function RootError({ retry }: { retry: () => void }) {
  return (
    <CardPage brand={<Brand name={clinicConfig.clinicName} />}>
      <h1 className="mb-2">Something went wrong</h1>
      <ErrorMessage retry={retry} />
    </CardPage>
  );
}
