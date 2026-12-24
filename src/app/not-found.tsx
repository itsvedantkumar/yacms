import type { Metadata } from 'next';
import { CardPage } from '@/components/card-page';
import { ClinicName } from '@/components/clinic-name';
import { Message } from '@/components/message-page';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <CardPage brand={<ClinicName />}>
      <h1 className="mb-2">Page not found</h1>
      <Message>
        This page does not exist. Check the address, or start again from Home.
      </Message>
    </CardPage>
  );
}
