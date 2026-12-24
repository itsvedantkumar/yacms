import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeNextPath } from '@/auth/next-path';
import { getDb } from '@/db/client';
import { isSetUp } from '@/services/setup';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function LoginPage({ searchParams }: Props) {
  const { next } = await searchParams;
  // A new clinic: nobody can sign in before there is an owner.
  if (!(await isSetUp(await getDb()))) redirect('/setup');
  return (
    <>
      <h1 className="mb-5">Sign in</h1>
      <LoginForm next={safeNextPath(next)} />
    </>
  );
}
