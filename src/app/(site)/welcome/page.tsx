import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { BrandMark } from '@/components/brand';
import { LinkButton, linkClass } from '@/components/button';
import { appUrl } from '@/domain/app-url';
import { isPublicDemo } from '@/domain/demo';
import dayEnd from './card-day-end.webp';
import log from './card-log.webp';
import stock from './card-stock.webp';
import whatsapp from './card-whatsapp.webp';
import { DeskPictures } from './desk-pictures';
import share from './share.jpg';
import { DEPLOY_ID, DEPLOY_URL, DESCRIPTION, REPO } from './site';

const DOCS = `${REPO}/blob/main/docs`;
const TITLE = 'YACMS: clinic software for a small Indian clinic';

export async function generateMetadata(): Promise<Metadata> {
  // The address is known only where the site runs, not where it is built.
  await connection();
  if (!isPublicDemo()) return {};
  const { src: url, width, height } = share;
  const card = {
    title: TITLE,
    description: DESCRIPTION,
    images: { url, width, height, alt: 'The OPD screen of YACMS' },
  };
  return {
    metadataBase: new URL(appUrl()),
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: '/' },
    openGraph: { ...card, type: 'website', url: '/' },
    twitter: { ...card, card: 'summary_large_image' },
  };
}

const CARDS = [
  {
    title: 'Bills on WhatsApp',
    text: 'Print the bill, or send the patient a link to it.',
    src: whatsapp,
    alt: 'A paid bill on a phone, with the button “Send bill on WhatsApp”',
  },
  {
    title: 'Cash and UPI at day end',
    text: 'The day’s total by cash, UPI, card and bank, with a count of the cash.',
    src: dayEnd,
    alt: 'The total collected on a day, and how much of it came in cash and by UPI',
  },
  {
    title: 'Every bill on record',
    text: 'Who made, cancelled or refunded a bill, and when.',
    src: log,
    alt: 'The log: a cancelled bill with the reason, who cancelled it and when',
  },
  {
    title: 'Stock from a photo',
    text: 'Your own AI assistant can enter a supplier’s bill from a photo. It is told to ask before it saves.',
    src: stock,
    alt: 'A photo of a supplier’s bill, kept with the stock that came with it',
  },
];

const STEPS = [
  {
    title: 'Sign up',
    text: 'Press the button below and continue with GitHub. An account there is free.',
  },
  {
    title: 'Name it and set a code',
    text: 'Type a name, choose Singapore for the database and switch off its “Auth”. Make up a setup code of at least 8 characters, write it down, and press Deploy.',
  },
  {
    title: 'Open your site',
    text: 'Your new address opens on the setup page. Type the code, name your clinic and choose your password.',
  },
];

const SECTION = 'mx-auto max-w-site px-gutter';
const HEADING = 'text-heading font-semibold text-balance md:text-display';

/** The front page of the public demo. `src/proxy.ts` shows it at `/` to new visitors. */
export default async function WelcomePage() {
  await connection();
  if (!isPublicDemo()) notFound();
  return (
    <div className="relative bg-surface">
      <a
        href="#content"
        className="absolute top-2 left-2 z-30 rounded-md bg-surface px-3 py-2 not-focus:sr-only"
      >
        Skip to content
      </a>
      <header className="absolute inset-x-0 top-0">
        <div className={`flex h-header items-center gap-2 ${SECTION}`}>
          <p className="mr-auto flex items-center gap-2.5 text-title font-semibold">
            <BrandMark />
            YACMS
          </p>
          {/* On a phone the same button is just below. */}
          <LinkButton href={`#${DEPLOY_ID}`} variant="bare" className="max-sm:hidden">
            Put it online
          </LinkButton>
          <LinkButton href="/login">Try the demo</LinkButton>
        </div>
      </header>
      <main id="content">
        <Start />
        <Cards />
        <PutItOnline />
        <BeforeRealUse />
      </main>
      <Footer />
    </div>
  );
}

function Start() {
  return (
    <div className="front-sky pt-header">
      <div className={`pt-8 pb-14 text-center md:pt-14 md:pb-20 ${SECTION}`}>
        <h1 className="mx-auto max-w-form text-hero">
          Run your clinic from one simple app
        </h1>
        <p className="mx-auto mt-5 max-w-form text-lead text-balance text-text">
          OPD tokens, admissions, bills, pharmacy stock and lab work, on a phone, tablet
          or computer. Free and open source.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <LinkButton href="/login" variant="primary" size="large">
            Try the demo
          </LinkButton>
          <LinkButton href={`#${DEPLOY_ID}`} size="large">
            Put it online
          </LinkButton>
        </div>
        <p className="mt-4 text-small text-quiet">
          No sign-up. The patients in it are made up.
        </p>
        <div className="mt-10 md:mt-14">
          <DeskPictures />
        </div>
      </div>
    </div>
  );
}

function Cards() {
  return (
    <section
      aria-labelledby="clinic-title"
      className={`py-14 text-center md:py-20 ${SECTION}`}
    >
      <h2 id="clinic-title" className={HEADING}>
        Made for a small Indian clinic
      </h2>
      <ul className="mt-8 grid gap-gap text-left sm:grid-cols-2 md:mt-12 lg:grid-cols-4">
        {CARDS.map(({ title, text, src, alt }) => (
          <li key={title} className="card overflow-hidden">
            <Image
              src={src}
              alt={alt}
              sizes="(min-width: 1120px) 249px, (min-width: 1024px) 24vw, (min-width: 640px) 48vw, 100vw"
              className="h-auto w-full border-b border-line"
            />
            <div className="p-gutter">
              <h3 className="text-title font-semibold">{title}</h3>
              <p className="mt-1 text-pretty text-text">{text}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mx-auto mt-8 max-w-form text-pretty text-quiet">
        It leaves out typed notes and prescriptions of OPD visits, typed lab results,
        insurance, ABHA and offline use.{' '}
        <Link href={`${DOCS}/what-each-desk-gets.md`} className={linkClass}>
          Everything each desk gets
        </Link>
      </p>
    </section>
  );
}

function PutItOnline() {
  return (
    <div className={SECTION}>
      <section
        id={DEPLOY_ID}
        aria-labelledby={`${DEPLOY_ID}-title`}
        className="card card-filled px-gutter py-10 md:p-12"
      >
        <h2 id={`${DEPLOY_ID}-title`} className={HEADING}>
          Put it online in three steps
        </h2>
        <p className="mt-2 max-w-form text-title text-pretty">
          You do all of it in the web browser. The app is free. Vercel, the company that
          will run your site, needs a paid plan for a working clinic.
        </p>
        <ol className="mt-8 grid gap-x-8 gap-y-6 md:mt-10 md:grid-cols-3">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} className="flex gap-3 md:block">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-surface font-semibold text-accent-dark"
              >
                {i + 1}
              </span>
              <div className="min-w-0 md:mt-3">
                <h3 className="text-title font-semibold">{title}</h3>
                <p className="mt-1 text-pretty">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        {/* The blue ring of the focus cannot be seen on blue. */}
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-5 md:mt-10">
          <LinkButton
            href={DEPLOY_URL}
            size="large"
            className="focus-visible:outline-white"
          >
            Continue on Vercel
          </LinkButton>
          <Link
            href={`${DOCS}/put-it-online.md`}
            className="-my-3 rounded-sm py-3 font-medium underline decoration-white/50 underline-offset-3 hover:decoration-white focus-visible:my-0 focus-visible:py-0 focus-visible:outline-white"
          >
            Every step, with help if you get stuck
          </Link>
        </div>
      </section>
    </div>
  );
}

function BeforeRealUse() {
  return (
    <section aria-labelledby="real-use-title" className={`py-14 md:py-20 ${SECTION}`}>
      <div className="mx-auto max-w-form">
        <h2 id="real-use-title" className="text-title font-semibold">
          Before real use
        </h2>
        <p className="mt-2 text-pretty text-text">
          Vercel’s free plan is only for personal use, so a working clinic needs a paid
          one, and a free database stops when its monthly allowance is used up. The app
          makes no backups by itself. Your accountant and your pharmacist should confirm
          GST, bill numbers and the Schedule H1 register.
        </p>
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-4">
          <Link href={`${DOCS}/going-live.md`} className={linkClass}>
            Going live, step by step
          </Link>
          <Link href={`${DOCS}/assumptions.md`} className={linkClass}>
            What the app assumes
          </Link>
        </p>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line bg-page">
      <div className={`flex flex-wrap justify-between gap-x-8 gap-y-4 py-8 ${SECTION}`}>
        <div className="text-quiet">
          <p>YACMS, Yet Another Clinic Management System</p>
          <p className="mt-1 text-small">
            Nothing here is legal or tax advice, and the software comes without any
            warranty.
          </p>
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-4">
          <li>
            <Link href={`${REPO}/blob/main/LICENSE`} className={linkClass}>
              MIT licence
            </Link>
          </li>
          <li>
            <Link href={REPO} className={linkClass}>
              Code on GitHub
            </Link>
          </li>
          <li>
            <Link href={`${REPO}/blob/main/SECURITY.md`} className={linkClass}>
              Report a security problem
            </Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}
