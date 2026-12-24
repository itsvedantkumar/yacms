import '@fontsource-variable/inter';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { CSSProperties, ReactNode } from 'react';
import { clinicConfig } from '../../clinic.config';
import './globals.css';

const { clinicName, accent, accentDark } = clinicConfig;

export const metadata: Metadata = {
  title: { default: clinicName, template: `%s | ${clinicName}` },
};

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
