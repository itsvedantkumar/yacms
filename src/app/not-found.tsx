import type { Metadata } from 'next';
import { MessagePage } from '@/components/message-page';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="px-4">
      <MessagePage title="Page not found" hasHomeLink>
        This page does not exist. Check the address, or start again from Home.
      </MessagePage>
    </main>
  );
}
