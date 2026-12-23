import type { Metadata } from 'next';
import { safeNextPath } from '@/auth/next-path';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function LoginPage({ searchParams }: Props) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="mb-6">Sign in</h1>
      <LoginForm next={safeNextPath(next)} />
    </>
  );
}
