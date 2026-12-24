import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isOpenDemo } from '@/auth/demo-login';
import { safeNextPath } from '@/auth/next-path';
import { getDb } from '@/db/client';
import { isSetUp } from '@/services/setup';
import { DemoButtons } from './demo-buttons';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function LoginPage({ searchParams }: Props) {
  const { next } = await searchParams;
  const db = await getDb();
  // A new clinic: nobody can sign in before there is an owner.
  if (!(await isSetUp(db))) redirect('/setup');
  const isDemo = await isOpenDemo(db);
  return (
    <>
      {isDemo ? (
        <>
          <DemoButtons />
          <h2 className="mt-6 mb-3 border-t border-line pt-5">
            Or sign in with a password
          </h2>
        </>
      ) : (
        <h1 className="mb-5">Sign in</h1>
      )}
      <LoginForm next={safeNextPath(next)} isDemo={isDemo} />
    </>
  );
}
