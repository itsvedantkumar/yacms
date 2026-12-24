import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ChangePasswordForm } from '@/app/(app)/change-password/change-password-form';
import { hasTemporaryPassword, requireUser } from '@/auth/session';
import { linkButtonClass } from '@/components/button';
import { SignOutButton } from '../sign-out-button';

export const metadata: Metadata = { title: 'Choose a new password' };

/** The only page for a login with a temporary password; for all others the app is open. */
export default async function ChoosePasswordPage() {
  const user = await requireUser({ allowTemporaryPassword: true });
  if (!(await hasTemporaryPassword())) redirect('/');
  return (
    <>
      <h1>Choose a new password</h1>
      <p className="mt-1 mb-5 text-quiet">
        Signed in as {user.name}. Your password is temporary: choose one only you know.
      </p>
      <ChangePasswordForm />
      <div className="mt-2 text-center">
        <SignOutButton className={`px-4 ${linkButtonClass}`}>Sign out</SignOutButton>
      </div>
    </>
  );
}
