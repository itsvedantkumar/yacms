import type { Metadata } from 'next';
import { requireUser } from '@/auth/session';
import { MessagePage } from '@/components/message-page';

export const metadata: Metadata = { title: 'Not allowed' };

export default async function NotAllowedPage() {
  await requireUser();
  return (
    <MessagePage title="Not allowed" hasHomeLink>
      Your login does not open this page. If you need it, ask the owner.
    </MessagePage>
  );
}
