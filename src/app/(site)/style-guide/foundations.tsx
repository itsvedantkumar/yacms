import type { ReactNode } from 'react';
import { DataTable } from '@/components/data-table';
import { Icon, type IconName, ICONS } from '@/components/icon';
import { Specimen } from './specimen';
import { ColourValue, TokenValue } from './token-value';

/** A card with a line between its rows. */
const LIST = 'divide-y divide-line card';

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
    use: 'Nearly everything that is written or drawn on a screen is one of these greys.',
    colours: [
      {
        token: 'ink',
        swatch: 'bg-ink text-surface',
        use: 'All normal text',
        partner: 'surface',
      },
      {
        token: 'text',
        swatch: 'bg-text text-line-soft',
        use: 'Menu entries, names of groups, a quiet status',
        partner: 'line-soft',
      },
      {
        token: 'quiet',
        swatch: 'bg-quiet text-ground',
        use: 'Labels, hints and second lines',
        partner: 'ground',
      },
      {
        token: 'edge',
        swatch: 'bg-edge text-surface',
        use: 'Border of a box to fill in',
        partner: 'surface',
        needs: 3,
      },
      {
        token: 'line-hover',
        swatch: 'bg-line-hover',
        use: 'Border of a button under the mouse',
      },
      {
        token: 'line-strong',
        swatch: 'bg-line-strong',
        use: 'Border of a button and of the search',
      },
      { token: 'line', swatch: 'bg-line', use: 'Border of a card, and between rows' },
      {
        token: 'line-soft',
        swatch: 'bg-line-soft text-text',
        use: 'Behind a quiet status',
        partner: 'text',
      },
    ],
  },
  {
    name: 'Grounds',
    use: 'White cards on a ground with a little of the clinic’s colour in it.',
    colours: [
      {
        token: 'surface',
        swatch: 'bg-surface text-ink',
        use: 'Cards, boxes and the menu',
        partner: 'ink',
      },
      {
        token: 'ground',
        swatch: 'bg-ground text-quiet',
        use: 'Behind the cards',
        partner: 'quiet',
      },
      {
        token: 'track',
        swatch: 'bg-track text-quiet',
        use: 'Behind the parts of a tab row',
        partner: 'quiet',
      },
      {
        token: 'page',
        swatch: 'bg-page text-text',
        use: 'Names of groups in a list, quiet areas in a card',
        partner: 'text',
      },
      {
        token: 'hover',
        swatch: 'bg-hover text-ink',
        use: 'A row under the mouse',
        partner: 'ink',
      },
    ],
  },
  {
    name: 'The clinic’s own colour',
    use: 'Each clinic chooses one colour and a darker one of the same kind. The light ones are mixed from it.',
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
        token: 'accent-bar',
        swatch: 'bg-accent-bar',
        use: 'Bars of the days before today',
      },
      {
        token: 'accent-soft',
        swatch: 'bg-accent-soft text-accent-dark',
        use: 'A soft button under the mouse, the line under a link',
        partner: 'accent-dark',
      },
      {
        token: 'tint',
        swatch: 'bg-tint text-accent-dark',
        use: 'Behind what is chosen, and a soft button',
        partner: 'accent-dark',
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
    name: 'Initials',
    use: 'Behind the initials of a person. They mean nothing: they only help to find someone again in a list.',
    colours: [
      {
        token: 'avatar-1',
        swatch: 'bg-avatar-1 text-avatar-ink-1',
        use: 'Mixed from the clinic’s colour',
        partner: 'avatar-ink-1',
      },
      {
        token: 'avatar-2',
        swatch: 'bg-avatar-2 text-avatar-ink-2',
        use: 'Green',
        partner: 'avatar-ink-2',
      },
      {
        token: 'avatar-3',
        swatch: 'bg-avatar-3 text-avatar-ink-3',
        use: 'Orange',
        partner: 'avatar-ink-3',
      },
      {
        token: 'avatar-4',
        swatch: 'bg-avatar-4 text-avatar-ink-4',
        use: 'Violet',
        partner: 'avatar-ink-4',
      },
      {
        token: 'avatar-5',
        swatch: 'bg-avatar-5 text-avatar-ink-5',
        use: 'Turquoise',
        partner: 'avatar-ink-5',
      },
      {
        token: 'avatar-6',
        swatch: 'bg-avatar-6 text-avatar-ink-6',
        use: 'Pink',
        partner: 'avatar-ink-6',
      },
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
    token: 'hero',
    look: 'text-hero font-semibold',
    sample: 'One simple app',
    use: 'Only the headline of the front page; smaller on a phone',
  },
  {
    token: 'display',
    look: 'text-display font-semibold',
    sample: 'Style guide',
    use: 'The title of this page, and the headings of the front page',
  },
  {
    token: 'amount',
    look: 'text-amount font-semibold',
    sample: '₹300',
    use: 'What is about to be collected',
  },
  {
    token: 'number',
    look: 'text-number font-semibold',
    sample: '₹14,952',
    use: 'The numbers of the day; smaller on a phone',
  },
  {
    token: 'heading',
    look: 'text-heading font-semibold',
    sample: 'Good morning, Meera',
    use: 'Title of a page; smaller on a phone',
  },
  {
    token: 'lead',
    look: 'text-lead',
    sample: 'Free and open source.',
    use: 'Only the sentence below the headline of the front page',
  },
  {
    token: 'title',
    look: 'text-title font-semibold',
    sample: 'Pending payments',
    use: 'Title of a card or a window',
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
  {
    token: 'tiny',
    look: 'text-tiny',
    sample: 'Departments',
    use: 'Groups of the menu, initials, days of a chart',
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
        use="Two of them cover almost every screen: one to read and a small one for labels."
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
    <ul className={LIST}>
      {sizes.map(({ token, look, sample, use }) => (
        <li
          key={token}
          className="gap-x-6 px-gutter py-4 md:grid md:grid-cols-5 md:items-center"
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
  { px: 12, bar: 'w-3', use: 'Inside a box, left and right, and beside initials' },
  { px: 20, bar: 'w-5', use: 'Between two boxes of a form' },
];
const SIZES_WITH_NAMES = [
  { token: 'gutter', bar: 'w-gutter', use: 'Left and right of every page' },
  { token: 'gap', bar: 'w-gap', use: 'Between two cards' },
  { token: 'button', bar: 'w-button', use: 'Inside a button, left and right' },
  { token: 'control', bar: 'w-control', use: 'Height of every button and box' },
  { token: 'little', bar: 'w-little', use: 'Height of a button in a row of a list' },
  { token: 'large', bar: 'w-large', use: 'Height of a button of the front page' },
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
        use="On a phone or tablet, buttons and boxes are taller, for fingers, and the space beside the page and between cards is smaller."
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

/** Not a `card`, inside which `gutter` is another size than beside the page. */
function BarList({
  rows,
}: {
  rows: { name: string; value?: ReactNode; bar: string; use: string }[];
}) {
  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-surface shadow-card">
      {rows.map(({ name, value, bar, use }) => (
        <li
          key={name}
          className="grid grid-cols-4 items-center gap-x-4 px-4 py-3 md:px-5"
        >
          <p className="font-medium">
            {name}
            {value && (
              <span className="block text-small font-normal text-quiet tabular-nums">
                {value}
              </span>
            )}
          </p>
          <div aria-hidden="true" className={`h-4 bg-accent-bar ${bar}`} />
          <p className="col-span-2 text-quiet">{use}</p>
        </li>
      ))}
    </ul>
  );
}

/** The bars are drawn to scale: the widest page fills the picture. */
const WIDTHS = [
  { token: 'page', bar: 'w-page', use: 'Every screen, right of the menu' },
  { token: 'site', bar: 'w-site', use: 'This page and the front page' },
  {
    token: 'sheet-full',
    bar: 'w-sheet-full',
    use: 'Discharge summary, as wide as A4',
    text: 'paper-full',
  },
  { token: 'form', bar: 'w-form', use: 'Forms, left under the title' },
  { token: 'paper', bar: 'w-paper', use: 'Bills and receipts, as wide as A5' },
  { token: 'dialog', bar: 'w-dialog', use: 'A window with one short question' },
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
    from: 'Below 768 px',
    text: 'The menu opens with a button, and the search has a line of its own. All cards stand below each other, and a table becomes a list of blocks. The main button of a long form stays at the bottom.',
  },
  {
    name: 'Tablet',
    from: '768 to 1023 px',
    text: 'The menu still opens with a button. Lists are shown as tables, and the numbers of the day stand two in a row.',
  },
  {
    name: 'Laptop',
    from: '1024 px and wider',
    text: 'The menu is always there. From about 1180 px, details open beside a list.',
  },
];

export function Layout() {
  return (
    <>
      <Specimen
        name="The frame"
        use="On a laptop. The menu and the header stay in view, the title and the cards scroll."
      >
        <div className="flex h-96 overflow-hidden rounded-card border border-line-strong bg-ground text-small">
          <div className="w-1/5 shrink-0 border-r border-line bg-surface p-3">
            Menu
            <Width token="menu" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3 px-4 pb-4">
            <div className="flex h-header shrink-0 items-center justify-between gap-3">
              <span className="flex h-control min-w-0 flex-1 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-quiet sm:max-w-64">
                <Icon name="search" />
                <span className="truncate">Search</span>
              </span>
              <span className="text-right">
                Header
                <Width token="header" />
              </span>
            </div>
            <p className="text-heading font-semibold">Title</p>
            <div className="flex min-h-0 flex-1 gap-3">
              <div className="min-w-0 flex-1 rounded-card border border-line bg-surface p-3">
                The list or form, in white cards
              </div>
              <div className="w-1/3 shrink-0 rounded-card border border-line bg-surface p-3">
                Details, a total
                <Width token="pane" />
              </div>
            </div>
          </div>
        </div>
      </Specimen>
      <Specimen
        name="Widths"
        use="What is read line by line has a widest size; drawn to scale."
      >
        <ul className={LIST}>
          {WIDTHS.map(({ token, bar, use, text }) => (
            <li
              key={token}
              className="grid grid-cols-3 items-center gap-x-4 px-gutter py-3"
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
                  viewBox="0 0 1400 10"
                  preserveAspectRatio="none"
                  className="mb-1.5 h-2 w-full"
                >
                  <rect height="10" className={`fill-accent-bar ${bar}`} />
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
        <DataTable
          caption="Sizes of screen"
          columns={[
            { header: 'Screen', cell: ({ name }) => name },
            { header: 'Width', cell: ({ from }) => from },
            { header: 'What changes', cell: ({ text }) => text, isLong: true },
          ]}
          rows={SCREENS}
          rowKey={({ name }) => name}
          empty={null}
        />
      </Specimen>
    </>
  );
}

function Width({ token }: { token: string }) {
  return (
    <span className="block text-quiet tabular-nums">
      <TokenValue name={`--spacing-${token}`} />
    </span>
  );
}

const CORNERS = [
  { token: 'sm', look: 'rounded-sm', use: 'Small buttons and token numbers' },
  { token: 'md', look: 'rounded-md', use: 'Buttons, boxes and menu entries' },
  { token: 'lg', look: 'rounded-lg', use: 'Rows of tabs, lists under a box' },
  { token: 'card', look: 'rounded-card', use: 'Cards' },
  { token: 'dialog', look: 'rounded-dialog', use: 'Windows' },
];
const SHADOWS = [
  { token: 'card', look: 'rounded-card shadow-card', use: 'Every card' },
  {
    token: 'filled',
    look: 'rounded-card card-filled',
    use: 'The one card in the clinic’s colour',
  },
  {
    token: 'chosen',
    look: 'rounded-sm shadow-chosen',
    use: 'The chosen part of a tab row',
  },
  { token: 'pop', look: 'rounded-lg shadow-pop', use: 'Lists that open under a box' },
  { token: 'dialog', look: 'rounded-dialog shadow-dialog', use: 'Windows' },
];

export function Corners() {
  return (
    <>
      <Specimen name="Corners" use="Five sizes, one for each kind of part.">
        <ul className="grid grid-cols-2 gap-6 md:grid-cols-5">
          {CORNERS.map(({ token, look, use }) => (
            <li key={token}>
              <div
                aria-hidden="true"
                className={`mb-2 h-20 border border-line-hover bg-surface ${look}`}
              />
              <p className="font-medium">
                {token}, <TokenValue name={`--radius-${token}`} />
              </p>
              <p className="text-small text-quiet">{use}</p>
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen name="Shadows" use="The higher something lies, the larger its shadow.">
        <ul className="grid grid-cols-2 gap-x-10 gap-y-10 md:grid-cols-5">
          {SHADOWS.map(({ token, look, use }) => (
            <li key={token}>
              <div aria-hidden="true" className={`mb-4 h-20 bg-surface ${look}`} />
              <p className="font-medium">{token}</p>
              <p className="text-small text-quiet">{use}</p>
            </li>
          ))}
        </ul>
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
        <ul className="grid card grid-cols-3 gap-px overflow-hidden md:grid-cols-5 lg:grid-cols-7">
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
