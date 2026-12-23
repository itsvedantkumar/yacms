import { ClinicName } from '@/components/clinic-name';
import { MessagePage } from '@/components/message-page';

export default function LinkNotFound() {
  return (
    <main className="px-3 pt-16">
      <ClinicName />
      <MessagePage title="Link not found">
        This link does not work. Please ask the clinic for a fresh copy.
      </MessagePage>
    </main>
  );
}
