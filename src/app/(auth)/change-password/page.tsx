import type { Metadata } from 'next';
import Link from 'next/link';
import { hasTemporaryPassword, requireUser } from '@/auth/session';
import { linkButtonClass } from '@/components/button';
import { SignOutButton } from '../sign-out-button';
import { ChangePasswordForm } from './change-password-form';

export const metadata: Metadata = { title: 'Change password' };

export default async function ChangePasswordPage() {
  const user = await requireUser({ allowTemporaryPassword: true });
  return (
    <>
      <h1>Change password</h1>
      <p className="mt-1 mb-5 text-quiet">
        Signed in as {user.name}. Choose a password only you know.
      </p>
      <ChangePasswordForm />
      <div className="mt-2 text-center">
        {(await hasTemporaryPassword()) || (
          <Link href="/" className={`px-4 ${linkButtonClass}`}>
            Back to Home
          </Link>
        )}
        <SignOutButton className={`px-4 ${linkButtonClass}`}>Sign out</SignOutButton>
      </div>
    </>
  );
}
