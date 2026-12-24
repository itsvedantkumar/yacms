import type { Metadata } from 'next';
import { requireUser } from '@/auth/session';
import { Page } from '@/components/page';
import { ChangePasswordForm } from './change-password-form';

export const metadata: Metadata = { title: 'Change password' };

export default async function ChangePasswordPage() {
  const user = await requireUser();
  return (
    <Page title="Change password" subtitle={`Signed in as ${user.name}`} width="form">
      <ChangePasswordForm isPage />
    </Page>
  );
}
