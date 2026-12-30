import type { Metadata } from 'next';
import Image, { getImageProps } from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/brand';
import { LinkButton, linkClass } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { Panel } from '@/components/panel';
import { appUrl } from '@/domain/app-url';
import { isPublicDemo } from '@/domain/demo';
import opdLaptop from './opd-laptop.webp';
import opdPhone from './opd-phone.webp';
import ownerLaptop from './owner-laptop.webp';
import ownerPhone from './owner-phone.webp';
import share from './share.jpg';
import { DEPLOY_ID, DEPLOY_URL, DESCRIPTION, REPO } from './site';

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

const DESKS: { title: string; icon: IconName; lines: string[] }[] = [
  {
    title: 'Front desk',
    icon: 'patients',
    lines: [
      'OPD visits with a token for each patient, and admissions (IPD).',
      'Receipts to print or to send on WhatsApp. Those for IPD print on quarter A4 sheets.',
      'A welcome message and a request for a Google review, written for you on WhatsApp.',
      'Pending payments, and one statement for each patient.',
    ],
  },
  {
    title: 'Doctor',
    icon: 'opd',
    lines: [
      'The patients admitted under this doctor, and nobody else’s.',
      'Discharge summaries, which the front desk can prepare.',
      'Only a doctor signs, with a password. Nothing prints before that.',
      'A signed summary stays as it is. A correction is a new version.',
    ],
  },
  {
    title: 'Pharmacy',
    icon: 'pharmacy',
    lines: [
      'Stock by batch, with manufacturing date, expiry and MRP.',
      'A new medicine and its first stock in one step.',
      'Sales by strip or by tablet.',
      'Alerts for low stock and expiry, and the Schedule H1 register.',
    ],
  },
  {
    title: 'Lab',
    icon: 'lab',
    lines: [
      'Bills with the tests from your own price list.',
      'Which samples are still to be taken.',
      'Which reports are still to be finished.',
    ],
  },
  {
    title: 'Owner',
    icon: 'reports',
    lines: [
      'The day’s collection, with a cash count.',
      'What each doctor’s share comes to.',
      'One switch, and only the owner makes bills and takes payments in OPD, pharmacy and lab.',
      'A log of every bill, payment, cancellation and refund.',
      'Price lists, and staff logins with the steps to sign in, ready to send.',
      'Bill numbers that go on when a new financial year starts.',
      'A private link lets your AI assistant add stock, doctors, prices and new patients from a photo, a voice note or a video, and keep photos of bills and prescriptions. It asks before it saves.',
    ],
  },
];

const STEPS = [
  {
    title: 'Sign up',
    text: 'Press the button below. Vercel, the company that will run your site, asks you to continue with GitHub; make a free account there if you have none. GitHub keeps your copy of the app, and you never have to open it.',
  },
  {
    title: 'Name it and make up a code',
    text: 'Type a name such as my-clinic, choose Singapore for the database, and switch off its “Auth”, which the app does not use. Then make up a setup code of at least 8 characters and write it down. Press Deploy and wait until Vercel says that your site is ready.',
  },
  {
    title: 'Open your site',
    text: 'Your new address opens on the setup page. Type the code, name your clinic and choose your password. Then you are signed in as the owner.',
  },
];

/** The front page of the public demo. `src/proxy.ts` shows it at `/` to new visitors. */
export default async function WelcomePage() {
  await connection();
  if (!isPublicDemo()) notFound();
  return (
    <div data-site="welcome">
      <a
        href="#content"
        className="absolute top-2 left-2 z-30 rounded-md bg-surface px-3 py-2 not-focus:sr-only"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex h-header max-w-site items-center gap-2 px-gutter">
          <p className="mr-auto flex items-center gap-2.5 text-title font-semibold">
            <BrandMark />
            YACMS
          </p>
          {/* On a phone the same button is just below. */}
          <LinkButton href={`#${DEPLOY_ID}`} variant="quiet" className="max-sm:hidden">
            Put it online
          </LinkButton>
          <LinkButton href="/login">Try the demo</LinkButton>
        </div>
      </header>
      <main id="content">
        <div className="mx-auto max-w-site px-gutter pt-10 pb-14 md:pt-16 md:pb-20">
          <h1 className="max-w-form text-display text-balance">
            Clinic software your front&nbsp;desk can use on day one
          </h1>
          <p className="mt-4 max-w-form text-title text-pretty text-quiet">
            Patients, OPD tokens, admissions, bills, pharmacy stock and lab work in one
            place, on a phone, tablet or computer. Free, and made for a small Indian
            clinic.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <LinkButton href="/login" variant="primary">
              Try the demo
            </LinkButton>
            <LinkButton href={`#${DEPLOY_ID}`}>Put it online</LinkButton>
          </div>
          <p className="mt-3 text-small text-quiet">
            The demo needs no sign-up. Its patients are made up.
          </p>
          <HeroPicture />
        </div>

        <Section
          id="desks"
          title="What each desk gets"
          text="Everyone has a login of their own and sees only what their job needs."
          isShaded
        >
          {/* The last of the five has the most to say and is as wide as two. */}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {DESKS.map(({ title, icon, lines }) => (
              <li key={title} className="grid sm:last:col-span-2">
                <Panel>
                  <h3 className="flex items-center gap-2.5 text-title font-semibold">
                    <span className="text-accent">
                      <Icon name={icon} size={20} />
                    </span>
                    {title}
                  </h3>
                  <ul
                    className={`mt-3 ${lines.length > 4 ? 'gap-x-8 sm:grid sm:grid-cols-2' : ''}`}
                  >
                    {lines.map((line) => (
                      <li
                        key={line}
                        className="border-t border-line-soft py-2.5 text-pretty"
                      >
                        {line}
                      </li>
                    ))}
                  </ul>
                </Panel>
              </li>
            ))}
          </ul>
          <p className="mt-6 max-w-form text-pretty text-quiet">
            It leaves out notes on OPD visits, prescriptions, typed lab results,
            insurance, ABHA and offline use.
          </p>
        </Section>

        <Section
          id="see-it"
          title="See it"
          text="The same app on the computer at the desk and on the phone in your pocket."
        >
          <div className="grid gap-x-6 gap-y-10 md:grid-cols-12">
            <Picture
              className="md:col-span-9"
              title="The owner’s day"
              text="What came in today, what is still to be paid and which doctors are here."
            >
              <Image
                src={ownerLaptop}
                alt="The owner’s home screen: money collected today, a chart of the last seven days, pending payments and the doctors of the day"
                sizes="(min-width: 1120px) 800px, (min-width: 768px) 75vw, 100vw"
                className={PICTURE}
              />
            </Picture>
            <Picture
              className="max-w-search md:col-span-3"
              title="On the phone"
              text="The same numbers, anywhere."
            >
              <Image
                src={ownerPhone}
                alt="The owner’s home screen on a phone, with the same numbers and the same chart"
                sizes="(min-width: 768px) 25vw, 320px"
                className={PICTURE}
              />
            </Picture>
          </div>
        </Section>

        <Section
          id={DEPLOY_ID}
          title="Put it online in three steps"
          text="You do all of it in the web browser. There is nothing to install."
          isShaded
        >
          <ol className="grid gap-x-8 gap-y-6 md:grid-cols-3">
            {STEPS.map(({ title, text }, i) => (
              <li key={title} className="flex gap-3 md:block">
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-semibold text-white"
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
          <div className="mt-8">
            <LinkButton href={DEPLOY_URL} variant="primary">
              Continue on Vercel
            </LinkButton>
          </div>
        </Section>

        <Section
          id="before-real-use"
          title="Before real use"
          text="Trying it out costs nothing. For real patients, see to these three first."
        >
          <ul className="grid gap-x-8 gap-y-6 md:grid-cols-3">
            <Point title="Choose paid plans">
              Vercel’s free plan is only for personal or non-commercial use. A free
              database stops when its monthly allowance is used up.
            </Point>
            <Point title="Set up backups">
              The app makes none by itself, and a free database keeps only a few hours to
              go back to.{' '}
              <Link href={`${REPO}/blob/main/docs/going-live.md`} className={linkClass}>
                Going live, step by step
              </Link>
            </Point>
            <Point title="Confirm the rules">
              Ask your accountant and your pharmacist about GST, bill numbers and the
              Schedule H1 register.{' '}
              <Link href={`${REPO}/blob/main/docs/assumptions.md`} className={linkClass}>
                What the app assumes
              </Link>
            </Point>
          </ul>
          <p className="mt-8 text-pretty text-quiet">
            Nothing here is legal or tax advice, and the software comes without any
            warranty.
          </p>
        </Section>
      </main>
      <footer className="border-t border-line bg-page">
        <div className="mx-auto flex max-w-site flex-wrap justify-between gap-x-8 gap-y-4 px-gutter py-8">
          <p className="text-quiet">YACMS, Yet Another Clinic Management System</p>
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
    </div>
  );
}

const PICTURE = 'h-auto w-full rounded-lg border border-line';

/** The OPD list on a laptop. On a phone that would be too small to read. */
function HeroPicture() {
  const alt =
    'The OPD screen: the visits of the day with their tokens, and the fee of one patient about to be collected';
  const now = { loading: 'eager', fetchPriority: 'high' } as const;
  const laptop = getImageProps({
    ...{ ...now, alt, src: opdLaptop },
    sizes: '(min-width: 1120px) 1072px, 100vw',
  }).props;
  const phone = getImageProps({ ...now, alt, src: opdPhone, sizes: '100vw' }).props;
  return (
    <picture>
      <source
        media="(min-width: 640px)"
        srcSet={laptop.srcSet}
        sizes={laptop.sizes}
        width={laptop.width}
        height={laptop.height}
      />
      <img {...phone} alt={alt} className={`mt-10 ${PICTURE}`} />
    </picture>
  );
}

type SectionProps = {
  id: string;
  title: string;
  text: string;
  isShaded?: boolean;
  children: ReactNode;
};

function Section({ id, title, text, isShaded = false, children }: SectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`border-t border-line py-14 md:py-20 ${isShaded ? 'bg-page' : ''}`}
    >
      <div className="mx-auto max-w-site px-gutter">
        <h2 id={`${id}-title`} className="text-number font-semibold">
          {title}
        </h2>
        <p className="mt-2 mb-8 max-w-form text-pretty text-quiet">{text}</p>
        {children}
      </div>
    </section>
  );
}

type PictureProps = {
  title: string;
  text: string;
  className: string;
  children: ReactNode;
};

function Picture({ title, text, className, children }: PictureProps) {
  return (
    <figure className={className}>
      {children}
      <figcaption className="mt-3">
        <span className="block font-semibold">{title}</span>
        <span className="block text-pretty text-quiet">{text}</span>
      </figcaption>
    </figure>
  );
}

function Point({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="border-t border-line pt-4">
      <h3 className="text-title font-semibold">{title}</h3>
      <p className="mt-1 text-pretty">{children}</p>
    </li>
  );
}
