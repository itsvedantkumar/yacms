import type { Metadata } from 'next';
import Link from 'next/link';
import type { ComponentType } from 'react';
import { BrandMark } from '@/components/brand';
import { linkClass } from '@/components/button';
import { clinicConfig } from '../../../../clinic.config';
import { Columns } from './columns';
import { Buttons, Choices, Fields, Links, Payment, Search } from './controls';
import { Colours, Corners, Icons, Layout, Spacing, Type } from './foundations';
import { type Section, SECTIONS } from './manifest';
import { MenuAndHeader } from './menu-and-header';
import {
  Badges,
  Cards,
  Dialogs,
  Messages,
  Numbers,
  People,
  Photos,
  SectionTabs,
  Tables,
} from './parts';
import { Paper, Templates } from './screens';
import { SectionNav } from './section-nav';

export const metadata: Metadata = { title: 'Style guide' };

const CONTENT: Record<Section['id'], ComponentType> = {
  colours: Colours,
  type: Type,
  spacing: Spacing,
  layout: Layout,
  corners: Corners,
  icons: Icons,
  buttons: Buttons,
  links: Links,
  fields: Fields,
  choices: Choices,
  search: Search,
  payment: Payment,
  badges: Badges,
  people: People,
  messages: Messages,
  cards: Cards,
  tables: Tables,
  photos: Photos,
  tabs: SectionTabs,
  numbers: Numbers,
  dialogs: Dialogs,
  columns: Columns,
  menu: MenuAndHeader,
  templates: Templates,
  paper: Paper,
};

const PRINCIPLES = [
  {
    title: 'The same place every time',
    text: 'The menu, the search and the page title never move, whoever is signed in.',
  },
  {
    title: 'Blue is the next step',
    text: 'The blue button is what most people press next. The buttons beside it are white.',
  },
  {
    title: 'Words before colour',
    text: 'Whoever cannot tell red from green can still read every screen.',
  },
];

export default function StyleGuidePage() {
  return (
    <div className="lg:flex">
      <a
        href="#content"
        className="absolute top-2 left-2 z-30 rounded-md bg-surface px-3 py-2 not-focus:sr-only"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 flex h-header items-center justify-between gap-3 border-b border-line bg-surface px-gutter lg:block lg:h-dvh lg:w-menu lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:px-0">
        <Link
          href="/"
          className="flex min-h-control min-w-0 items-center gap-2.5 font-semibold lg:h-header lg:px-5"
        >
          <BrandMark />
          <span className="truncate">{clinicConfig.clinicName}</span>
        </Link>
        <SectionNav />
      </header>
      <main
        id="content"
        className="mx-auto w-full max-w-site min-w-0 px-gutter pb-24 md:px-10 lg:px-12"
      >
        <div className="pt-10 md:pt-16">
          <h1 className="text-display">Style guide</h1>
          <p className="mt-4 max-w-form text-title text-pretty text-quiet">
            Every screen of this app is built from the parts on this page, and from
            nothing else. That is why they all look and work the same.
          </p>
          <ul className="mt-10 grid gap-6 border-t border-line-strong pt-6 md:grid-cols-3">
            {PRINCIPLES.map(({ title, text }) => (
              <li key={title}>
                <p className="font-semibold">{title}</p>
                <p className="mt-1 text-quiet">{text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-10 max-w-form text-pretty text-quiet">
            The people, bills and amounts here are made up. The small grey word beside a
            name is what developers call that part.{' '}
            <Link href="/" className={linkClass}>
              Go to the app
            </Link>
          </p>
        </div>
        {SECTIONS.map(({ id, title, text }) => {
          const Content = CONTENT[id];
          return (
            <section
              key={id}
              id={id}
              aria-labelledby={`${id}-title`}
              className="mt-20 border-t border-line-strong pt-10"
            >
              <h2 id={`${id}-title`} className="text-number font-semibold">
                {title}
              </h2>
              <p className="mt-2 max-w-form text-pretty text-quiet">{text}</p>
              <Content />
            </section>
          );
        })}
      </main>
    </div>
  );
}
