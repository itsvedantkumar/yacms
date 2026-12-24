import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getDb } from '@/db/client';
import { hasSetupCode, isSetUp } from '@/services/setup';
import { SetupForm } from './setup-form';

export const metadata: Metadata = { title: 'Set up your clinic' };

/** Open to everyone until the clinic has its first login, and never again after that. */
export default async function SetupPage() {
  await connection();
  if (await isSetUp(await getDb())) redirect('/login');
  if (!hasSetupCode()) return <AddSetupCode />;
  return (
    <>
      <h1>Set up your clinic</h1>
      <p className="mt-1 mb-5 text-quiet">
        You do this once. The clinic details can be changed later in Settings.
      </p>
      <SetupForm />
    </>
  );
}

function AddSetupCode() {
  return (
    <>
      <h1>Add a setup code first</h1>
      <p className="mt-1 mb-5 text-quiet">
        It shows that this site is yours. Without it, nobody can set up the clinic.
      </p>
      <ol className="list-decimal space-y-3 pl-5 marker:text-quiet">
        <li>
          On Vercel, open your project and choose{' '}
          <strong className="font-semibold">Environment Variables</strong>.
        </li>
        <li>
          Add one with the name <strong className="font-semibold">SETUP_CODE</strong>. As
          its value, make up a code of at least 8 characters; a shorter one, or one that
          is easy to guess, does not count. Press{' '}
          <strong className="font-semibold">Save</strong>.
        </li>
        <li>
          Under <strong className="font-semibold">Deployments</strong>, open the menu of
          the newest one and press <strong className="font-semibold">Redeploy</strong>.
          When it is ready, load this page again.
        </li>
      </ol>
    </>
  );
}
