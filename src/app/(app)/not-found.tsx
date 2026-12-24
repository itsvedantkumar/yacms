'use client';

import { usePathname } from 'next/navigation';
import { MessagePage } from '@/components/message-page';

/** What a section of the app shows one of, by the start of its address. */
const RECORDS: Record<string, { message: string; text: string }> = {
  bills: { message: 'Bill not found', text: 'Check the bill number.' },
  payments: { message: 'Receipt not found', text: 'Check the receipt number.' },
  patients: {
    message: 'Patient not found',
    text: 'Find the patient by name or phone number.',
  },
  statement: {
    message: 'Patient not found',
    text: 'Find the patient by name or phone number.',
  },
  ipd: { message: 'IPD stay not found', text: 'Look for the patient in the IPD list.' },
};
const ANYTHING = {
  message: 'There is nothing here',
  text: 'It may have been typed wrongly.',
};

export default function NotFound() {
  const { message, text } = RECORDS[usePathname().split('/')[1]!] ?? ANYTHING;
  return (
    <MessagePage title="Not found" message={message}>
      {text}
    </MessagePage>
  );
}
