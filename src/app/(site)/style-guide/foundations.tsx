import type { ReactNode } from 'react';
import { DataTable } from '@/components/data-table';
import { Icon, type IconName, ICONS } from '@/components/icon';
import { PageFrame, Specimen, State, States } from './specimen';
import { ColourValue, TokenValue } from './token-value';

type Colour = {
  token: string;
  swatch: string;
  use: string;
  partner?: string;
  /** Text needs 4.5. */
  needs?: number;
};

const COLOURS: { name: string; use: string; colours: Colour[] }[] = [
  {
    name: 'Text and lines',
    use: 'Nearly everything on a screen is one of these greys.',
    colours: [
      {
        token: 'ink',
        swatch: 'bg-ink text-surface',
        use: 'All normal text',
        partner: 'surface',
      },
      {
        token: 'quiet',
        swatch: 'bg-quiet text-page',
        use: 'Labels, hints and second lines',
        partner: 'page',
      },
      {
        token: 'edge',
        swatch: 'bg-edge text-surface',
        use: 'Border of a box to fill in',
        partner: 'surface',
        needs: 3,
      },
      { token: 'line-strong', swatch: 'bg-line-strong', use: 'Border of a button' },
      { token: 'line', swatch: 'bg-line', use: 'Border of a card, and between areas' },
      {
        token: 'line-soft',
        swatch: 'bg-line-soft text-quiet',
        use: 'Between two rows, and a quiet status',
        partner: 'quiet',
      },
      {
        token: 'page',
        swatch: 'bg-page text-ink',
        use: 'Table heads and quiet areas',
        partner: 'ink',
      },
      {
        token: 'surface',
        swatch: 'bg-surface text-ink',
        use: 'The page itself, cards and boxes',
        partner: 'ink',
      },
    ],
  },
  {
    name: 'The clinic’s own colour',
    use: 'Each clinic chooses one colour and a darker one of the same kind. The two light ones are mixed from it.',
    colours: [
      {
        token: 'accent',
        swatch: 'bg-accent text-white',
        use: 'Main button, links, what is chosen',
        partner: 'white',
      },
      {
        token: 'accent-dark',
        swatch: 'bg-accent-dark text-white',
        use: 'Main button under the mouse',
        partner: 'white',
      },
      {
        token: 'accent-soft',
        swatch: 'bg-accent-soft',
        use: 'Bars of the days before today',
      },
      {
        token: 'tint',
        swatch: 'bg-tint text-accent',
        use: 'Behind the chosen row or answer',
        partner: 'accent',
      },
    ],
  },
  {
    name: 'How something stands',
    use: 'Red is for what went wrong or cannot be undone, amber for what still needs doing, green for what is done.',
    colours: [
      {
        token: 'danger',
        swatch: 'bg-danger text-danger-tint',
        use: 'Mistakes, cancel and refund',
        partner: 'danger-tint',
      },
      {
        token: 'danger-dark',
        swatch: 'bg-danger-dark text-danger-tint',
        use: 'Words of a red status',
        partner: 'danger-tint',
      },
      {
        token: 'danger-tint',
        swatch: 'bg-danger-tint text-danger-dark',
        use: 'Behind a red status or message',
        partner: 'danger-dark',
      },
      {
        token: 'good',
        swatch: 'bg-good text-good-tint',
        use: 'Words of a green status',
        partner: 'good-tint',
      },
      {
        token: 'good-tint',
        swatch: 'bg-good-tint text-good',
        use: 'Behind a green status',
        partner: 'good',
      },
      {
        token: 'warn',
        swatch: 'bg-warn text-warn-tint',
        use: 'Words of an amber status',
        partner: 'warn-tint',
      },
      {
        token: 'warn-tint',
        swatch: 'bg-warn-tint text-warn',
        use: 'Behind an amber status or message',
        partner: 'warn',
      },
      { token: 'warn-line', swatch: 'bg-warn-line', use: 'Border of an amber message' },
    ],
  },
  {
    name: 'Menu',
    use: 'Dark, so that the menu is never mistaken for a part of the page.',
    colours: [
      {
        token: 'menu',
        swatch: 'bg-menu text-menu-ink',
        use: 'Behind the menu',
        partner: 'menu-ink',
      },
      {
        token: 'menu-ink',
        swatch: 'bg-menu-ink text-menu',
        use: 'Words and icons of the menu',
        partner: 'menu',
      },
      {
        token: 'menu-active',
        swatch: 'bg-menu-active text-white',
        use: 'Behind the screen that is open',
        partner: 'white',
      },
      { token: 'menu-line', swatch: 'bg-menu-line', use: 'Line above the user’s name' },
    ],
  },
  {
    name: 'Paper',
    use: 'Only on bills, receipts and other prints.',
    colours: [
      {
        token: 'black',
        swatch: 'bg-black text-white',
        use: 'Text and main lines',
        partner: 'white',
      },
      {
        token: 'white',
        swatch: 'bg-white text-black',
        use: 'The paper, and words on blue',
        partner: 'black',
      },
      {
        token: 'paper-quiet',
        swatch: 'bg-paper-quiet text-white',
        use: 'Labels and small print',
        partner: 'white',
      },
      {
        token: 'paper-line',
        swatch: 'bg-paper-line',
        use: 'Between two lines of a bill',
      },
    ],
  },
];

export function Colours() {
  return (
    <>
      <p className="mt-2 max-w-form text-pretty text-quiet">
        The number says how clearly two colours differ. Text needs 4.5 to 1 or more, and
        the border of a box 3 to 1 or more.
      </p>
      {COLOURS.map(({ name, use, colours }) => (
        <Specimen key={name} name={name} use={use}>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-4">
            {colours.map(({ token, swatch, use, partner, needs = 4.5 }) => (
              <li key={token} className="min-w-0">
                <div
                  aria-hidden="true"
                  className={`mb-2 flex h-20 items-end rounded-lg border border-line px-3 py-2 text-number font-semibold ${swatch}`}
                >
                  {partner && 'Aa'}
                </div>
                <p className="font-medium">{token}</p>
                <p className="text-small text-quiet">{use}</p>
                <p className="mt-1 text-small text-quiet tabular-nums">
                  <ColourValue token={token} partner={partner} needs={needs} />
                </p>
              </li>
            ))}
          </ul>
        </Specimen>
      ))}
    </>
  );
}

const SIZES = [
  {
    token: 'display',
    look: 'text-display font-semibold',
    sample: '₹14,952',
    use: 'Front page and the title above',
  },
  {
    token: 'number',
    look: 'text-number font-semibold',
    sample: '₹14,952',
    use: 'The numbers of the day',
  },
  {
    token: 'title',
    look: 'text-title font-semibold',
    sample: 'Pending payments',
    use: 'Title of a page or dialog',
  },
  {
    token: 'body',
    look: 'text-body',
    sample: 'Asha Example, 34 y, Female',
    use: 'Everything else',
  },
  {
    token: 'control',
    look: 'text-control font-medium',
    sample: 'Collect ₹300',
    use: 'In buttons and boxes; larger on a phone',
  },
  {
    token: 'small',
    look: 'text-small',
    sample: 'Receipt R-000214, 4:05 pm',
    use: 'Labels, hints and table heads',
  },
];
const PAPER_SIZES = [
  {
    token: 'paper-title',
    look: 'text-paper-title font-bold',
    sample: 'Example Clinic',
    use: 'Name of the clinic',
  },
  {
    token: 'paper-strong',
    look: 'text-paper-strong font-bold',
    sample: 'Total ₹1,250',
    use: 'Total and balance',
  },
  {
    token: 'paper-body',
    look: 'text-paper-body',
    sample: 'Consultation, Dr Demo One',
    use: 'Lines of a bill',
  },
  {
    token: 'paper-small',
    look: 'text-paper-small',
    sample: 'GSTIN, registration number',
    use: 'Labels and small print',
  },
];
const WEIGHTS = [
  { token: 'normal', look: 'font-normal', use: 'Reading' },
  { token: 'medium', look: 'font-medium', use: 'Labels and buttons' },
  { token: 'semibold', look: 'font-semibold', use: 'Titles, names, totals' },
  { token: 'bold', look: 'font-bold', use: 'Paper only' },
];

export function Type() {
  return (
    <>
      <Specimen
        name="Sizes on the screen"
        use="Two sizes cover almost every screen: one to read and a small one for labels."
      >
        <SizeList sizes={SIZES} />
      </Specimen>
      <Specimen name="Sizes on paper" use="For bills, receipts and other prints.">
        <SizeList sizes={PAPER_SIZES} paper="a5" />
      </Specimen>
      <Specimen
        name="Sizes on a quarter sheet"
        use="The same four, smaller, for the papers of a stay. Nothing on paper is smaller than these."
      >
        <SizeList sizes={PAPER_SIZES} paper="quarter" />
      </Specimen>
      <Specimen name="Weights" use="Heavier text is what to read first.">
        <ul className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {WEIGHTS.map(({ token, look, use }) => (
            <li key={token}>
              <p className={`text-title ${look}`}>Asha Example</p>
              <p className="mt-1 text-small text-quiet">
                {token}, <TokenValue name={`--font-weight-${token}`} />
              </p>
              <p className="text-small text-quiet">{use}</p>
            </li>
          ))}
        </ul>
      </Specimen>
    </>
  );
}

function SizeList({ sizes, paper }: { sizes: typeof SIZES; paper?: 'a5' | 'quarter' }) {
  const within = paper && `[data-paper='${paper}']`;
  return (
    <ul className="border-t border-line">
      {sizes.map(({ token, look, sample, use }) => (
        <li
          key={token}
          className="gap-x-6 border-b border-line-soft py-4 md:grid md:grid-cols-5 md:items-center"
        >
          <p data-paper={paper} className={`min-w-0 md:col-span-3 ${look}`}>
            {sample}
          </p>
          <p className="text-small text-quiet max-md:mt-2 md:col-span-2">
            <span className="block text-body font-medium text-ink">{token}</span>
            {use}
            <span className="block tabular-nums">
              <TokenValue name={`--text-${token}`} within={within} /> on a line of{' '}
              <TokenValue name={`--text-${token}--line-height`} within={within} />
            </span>
          </p>
        </li>
      ))}
    </ul>
  );
}

const STEPS = [
  { px: 4, bar: 'w-1', use: 'Between a label and its box' },
  { px: 8, bar: 'w-2', use: 'Between two buttons' },
  { px: 12, bar: 'w-3', use: 'Inside a button or box, left and right' },
  { px: 20, bar: 'w-5', use: 'Between two boxes of a form, and inside a card' },
];
const SIZES_WITH_NAMES = [
  { token: 'gutter', bar: 'w-gutter', use: 'Left and right of every page' },
  { token: 'control', bar: 'w-control', use: 'Height of every button and box' },
  { token: 'row', bar: 'w-row', use: 'Height of a table row' },
];

export function Spacing() {
  return (
    <>
      <Specimen name="Gaps" use="The four that are used most.">
        <BarList
          rows={STEPS.map(({ px, bar, use }) => ({ name: `${px} px`, bar, use }))}
        />
      </Specimen>
      <Specimen
        name="Sizes with a name"
        use="On a phone or tablet, buttons and boxes are taller, for fingers, and the space beside the page is smaller."
      >
        <BarList
          rows={SIZES_WITH_NAMES.map(({ token, bar, use }) => ({
            name: token,
            value: <TokenValue name={`--spacing-${token}`} />,
            bar,
            use,
          }))}
        />
      </Specimen>
    </>
  );
}

function BarList({
  rows,
}: {
  rows: { name: string; value?: ReactNode; bar: string; use: string }[];
}) {
  return (
    <ul className="border-t border-line">
      {rows.map(({ name, value, bar, use }) => (
        <li
          key={name}
          className="grid grid-cols-4 items-center gap-x-4 border-b border-line-soft py-3"
        >
          <p className="font-medium">
            {name}
            {value && (
              <span className="block text-small font-normal text-quiet tabular-nums">
                {value}
              </span>
            )}
          </p>
          <div aria-hidden="true" className={`h-4 bg-accent ${bar}`} />
          <p className="col-span-2 text-quiet">{use}</p>
        </li>
      ))}
    </ul>
  );
}

/** The bars are drawn to scale: the widest page fills the picture. */
const WIDTHS = [
  { token: 'site', bar: 'w-site', use: 'This page and the front page' },
  {
    token: 'sheet-full',
    bar: 'w-sheet-full',
    use: 'Discharge summary, as wide as A4',
    text: 'paper-full',
  },
  { token: 'form', bar: 'w-form', use: 'Forms, left under the title' },
  { token: 'paper', bar: 'w-paper', use: 'Bills and receipts, as wide as A5' },
  { token: 'auth', bar: 'w-auth', use: 'Sign in' },
  {
    token: 'sheet-quarter',
    bar: 'w-sheet-quarter',
    use: 'Papers of a stay, as wide as a quarter of A4',
    text: 'paper-quarter',
  },
];
const SCREENS = [
  {
    name: 'Phone',
    from: 'Below 768 px (48 rem)',
    text: 'The menu opens with a button, and the title has a line of its own below the header. A table becomes a list of blocks. The main button stays at the bottom.',
  },
  {
    name: 'Tablet',
    from: '768 to 1023 px',
    text: 'The menu still opens with a button. Lists are shown as tables.',
  },
  {
    name: 'Laptop',
    from: '1024 px (64 rem) and wider',
    text: 'The menu is always there, and details open beside a list.',
  },
];

export function Layout() {
  return (
    <>
      <Specimen
        name="The frame"
        use="On a laptop. Lists fill the width that is left, so a larger screen shows more of them."
      >
        <div className="flex h-80 overflow-hidden rounded-lg border border-line text-small">
          <Area name="Menu" token="menu" look="w-1/5 bg-menu text-white" />
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-header shrink-0 items-center justify-between gap-3 border-b border-line px-3">
              <span className="text-title font-semibold">Title</span>
              <span className="text-right">
                Header, <TokenValue name="--spacing-header" />
              </span>
            </div>
            <div className="flex min-h-0 flex-1">
              <div className="min-w-0 flex-1 p-3">
                The list or form, with <TokenValue name="--spacing-gutter" /> of space at
                its sides
              </div>
              <Area name="Pane" token="pane" look="w-1/3 border-l border-line bg-page" />
            </div>
          </div>
        </div>
      </Specimen>
      <Specimen
        name="Widths"
        use="What is read line by line has a widest size; drawn to scale."
      >
        <ul className="border-t border-line">
          {WIDTHS.map(({ token, bar, use, text }) => (
            <li
              key={token}
              className="grid grid-cols-3 items-center gap-x-4 border-b border-line-soft py-3"
            >
              <p className="font-medium">
                {token}
                <span className="block text-small font-normal text-quiet tabular-nums">
                  <TokenValue name={`--container-${token}`} />
                </span>
              </p>
              <div className="col-span-2">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 1120 10"
                  preserveAspectRatio="none"
                  className="mb-1.5 h-2 w-full"
                >
                  <rect height="10" className={`fill-accent ${bar}`} />
                </svg>
                <p className="text-small text-quiet">
                  {use}
                  {text && (
                    <>
                      . Between its margins: {text},{' '}
                      <TokenValue name={`--container-${text}`} />
                    </>
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen name="Three sizes of screen" use="What changes, and from which width.">
        <PageFrame>
          <div className="-my-px">
            <DataTable
              caption="Sizes of screen"
              columns={[
                {
                  header: 'Screen',
                  cell: ({ name }) => <strong className="font-semibold">{name}</strong>,
                },
                { header: 'Width', cell: ({ from }) => from },
                { header: 'What changes', cell: ({ text }) => text, isLong: true },
              ]}
              rows={SCREENS}
              rowKey={({ name }) => name}
              empty={null}
            />
          </div>
        </PageFrame>
      </Specimen>
    </>
  );
}

function Area({ name, token, look }: { name: string; token: string; look: string }) {
  return (
    <div className={`shrink-0 p-3 ${look}`}>
      {name}
      <span className="block tabular-nums">
        <TokenValue name={`--spacing-${token}`} />
      </span>
    </div>
  );
}

const CORNERS = [
  { token: 'sm', look: 'rounded-sm', use: 'Status and menu entries' },
  { token: 'md', look: 'rounded-md', use: 'Buttons and boxes' },
  { token: 'lg', look: 'rounded-lg', use: 'Cards' },
  { token: 'xl', look: 'rounded-xl', use: 'Dialogs' },
];

export function Corners() {
  return (
    <>
      <Specimen name="Corners" use="Four sizes, one for each kind of part.">
        <ul className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {CORNERS.map(({ token, look, use }) => (
            <li key={token}>
              <div
                aria-hidden="true"
                className={`mb-2 h-20 border border-edge bg-page ${look}`}
              />
              <p className="font-medium">
                {token}, <TokenValue name={`--radius-${token}`} />
              </p>
              <p className="text-small text-quiet">{use}</p>
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen name="Shadows" use="Two heights above the page.">
        <States columns={2}>
          <State label="pop">
            <div className="mx-4 mt-2 mb-6 rounded-md border border-line-strong bg-surface p-4 shadow-pop">
              Lists that open under a box
            </div>
          </State>
          <State label="dialog">
            <div className="mx-4 mt-2 mb-6 rounded-xl bg-surface p-4 shadow-dialog">
              Dialogs
            </div>
          </State>
        </States>
      </Specimen>
    </>
  );
}

const ICON_SIZES = [
  { size: 16, use: 'inside a box' },
  { size: 18, use: 'everywhere else' },
  { size: 20, use: 'where it stands alone' },
] as const;

export function Icons() {
  return (
    <>
      <Specimen
        name="All icons"
        code="Icon"
        use="Each stands for one thing only, and that thing has the same icon everywhere."
      >
        <ul className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line md:grid-cols-5 lg:grid-cols-7">
          {(Object.keys(ICONS) as IconName[]).map((name) => (
            <li
              key={name}
              className="flex flex-col items-center gap-2 py-5 outline outline-line"
            >
              <Icon name={name} size={20} />
              <span className="text-small text-quiet">{name}</span>
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen name="Sizes" use="The lines keep their thickness in all three.">
        <ul className="flex flex-wrap gap-x-10 gap-y-4">
          {ICON_SIZES.map(({ size, use }) => (
            <li key={size} className="flex items-center gap-3">
              <Icon name="patients" size={size} />
              <span>
                {size} px <span className="text-quiet">{use}</span>
              </span>
            </li>
          ))}
        </ul>
      </Specimen>
    </>
  );
}
