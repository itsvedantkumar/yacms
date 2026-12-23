import { MessagePage } from '@/components/message-page';

export default function NotFound() {
  return (
    <MessagePage title="Not found" hasHomeLink>
      There is nothing here. It may have been typed wrongly.
    </MessagePage>
  );
}
