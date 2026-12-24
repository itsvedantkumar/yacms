import { CardPage } from '@/components/card-page';
import { ClinicName } from '@/components/clinic-name';
import { Message } from '@/components/message-page';

export default function LinkNotFound() {
  return (
    <CardPage brand={<ClinicName />}>
      <h1 className="mb-2">Link not found</h1>
      <Message action={null}>
        This link does not work. Please ask the clinic for a fresh copy.
      </Message>
    </CardPage>
  );
}
