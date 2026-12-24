import '@fontsource-variable/inter';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { CSSProperties, ReactNode } from 'react';
import { getPublicClinicName } from '@/services/clinic-name';
import { clinicConfig } from '../../clinic.config';
import './globals.css';

const { accent, accentDark } = clinicConfig;

export async function generateMetadata(): Promise<Metadata> {
  // The build must not ask the database.
  await connection();
  const clinicName = await getPublicClinicName();
  return { title: { default: clinicName, template: `%s | ${clinicName}` } };
}

/** The colours in globals.css are made from these. */
const colours = {
  '--clinic-accent': accent,
  '--clinic-accent-dark': accentDark,
} as CSSProperties;

export default async function RootLayout({ children }: { children: ReactNode }) {
  // A page made at build time could not carry the script nonce of each request.
  await connection();
  return (
    <html lang="en-IN" style={colours}>
      <body className="bg-surface text-ink antialiased">{children}</body>
    </html>
  );
}
