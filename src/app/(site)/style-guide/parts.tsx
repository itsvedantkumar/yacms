import { BarChart } from '@/components/bar-chart';
import { Button, LinkButton } from '@/components/button';
import { type Column, DataTable } from '@/components/data-table';
import { DemoStrip } from '@/components/demo-banner';
import { dialogClass } from '@/components/dialog-class';
import { EmptyState } from '@/components/empty-state';
import { TextAreaField } from '@/components/field';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { PhotoStrip } from '@/components/photo-strip';
import { StatCards } from '@/components/stat';
import { BillStatusBadge, StatusBadge, type Tone } from '@/components/status-badge';
import { Tabs } from '@/components/tabs';
import { formatINR } from '@/domain/money';
import prescription from '../../../../scripts/demo/photos/prescription.webp';
import supplierBill from '../../../../scripts/demo/photos/supplier-bill.webp';
import { ConfirmButton, DialogButton, FormErrorStates } from './live';
import { ASHA, LONG_NAME } from './samples';
import { PageFrame, Specimen, State, States } from './specimen';

const TONES: { tone: Tone; words: string; use: string }[] = [
  { tone: 'good', words: 'Report ready', use: 'Done, nothing left to do' },
  { tone: 'warn', words: 'Running low', use: 'Someone should look at it' },
  { tone: 'bad', words: 'Expired', use: 'Expired, out of stock or an error' },
  { tone: 'quiet', words: 'Discharged', use: 'Over, or not for now' },
];

const NO_BILL = {
  status: 'issued' as const,
  onIpdAccount: false,
  paidPaise: 0,
  balancePaise: 60_000,
};
const BILL_STATES = [
  {
    bill: { ...NO_BILL, paidPaise: 60_000, balancePaise: 0 },
    use: 'All of it, or a bill of ₹0',
  },
  {
    bill: { ...NO_BILL, paidPaise: 45_000, balancePaise: 15_000 },
    use: 'A part is still to come',
  },
  { bill: NO_BILL, use: 'Nothing yet' },
  {
    bill: { ...NO_BILL, paidPaise: 70_000, balancePaise: -10_000 },
    use: 'The patient paid too much',
  },
  { bill: { ...NO_BILL, onIpdAccount: true, balancePaise: 0 }, use: 'Paid at discharge' },
  {
    bill: { ...NO_BILL, status: 'cancelled' as const, balancePaise: 0 },
    use: 'Counts nowhere',
  },
];

export function Badges() {
  return (
    <>
      <Specimen
        name="The four kinds"
        code="StatusBadge"
        use="One or two words. The kind says how it stands, the words say what it is."
      >
        <ul className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {TONES.map(({ tone, words, use }) => (
            <li key={tone}>
              <StatusBadge tone={tone}>{words}</StatusBadge>
              <p className="mt-2 font-medium">{tone}</p>
              <p className="text-small text-quiet">{use}</p>
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen
        name="Status of a bill"
        code="BillStatusBadge"
        use="Worked out from the bill itself, so it is the same in every list."
      >
        <ul className="grid grid-cols-2 gap-6 md:grid-cols-3">
          {BILL_STATES.map(({ bill, use }) => (
            <li key={use}>
              <BillStatusBadge bill={bill} />
              <p className="mt-2 text-small text-quiet">{use}</p>
            </li>
          ))}
        </ul>
      </Specimen>
    </>
  );
}

export function Messages() {
  return (
    <>
      <Specimen
        name="Something to know"
        code="Notice"
        use="Above what it is about, for as long as it is true."
      >
        <Notice>This bill was cancelled on 23 Dec 2026: billed twice.</Notice>
      </Specimen>
      <Specimen
        name="Not saved"
        code="FormError"
        use="Just above the button of a form, when the problem belongs to no single box."
      >
        <FormErrorStates />
      </Specimen>
      <Specimen
        name="Nothing here"
        code="EmptyState, MessagePage"
        use="In place of an empty list, or of a page that cannot be shown. It says what is missing and what to do next."
      >
        <States columns={2}>
          <State label="With words">
            <EmptyState title="No visits on this day">
              Choose another day, or book a visit.
            </EmptyState>
          </State>
          <State label="With a button">
            <EmptyState
              title="Bill not found"
              action={
                <LinkButton href="#messages" variant="primary">
                  Home
                </LinkButton>
              }
            >
              Check the bill number.
            </EmptyState>
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Demo line"
        code="DemoBanner"
        use="At the top of every screen of a demo, and never in a real clinic."
      >
        <div className="overflow-hidden rounded-lg border border-line">
          <DemoStrip />
          <div className="h-16" />
        </div>
      </Specimen>
    </>
  );
}

export function Cards() {
  return (
    <Specimen
      name="Card"
      code="Panel"
      use="For one part of a form or of a record. With a title when there is more than one."
    >
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Panel title="Next of kin">
          <p>Mahesh Specimen</p>
          <p className="text-quiet">Brother, 90000 00031</p>
        </Panel>
        <Panel>
          <p>A card without a title, when the page title already says what it is.</p>
        </Panel>
      </div>
    </Specimen>
  );
}

type Visit = {
  token: number;
  patient: string;
  visit: string;
  feePaise: number;
  paidPaise: number;
  isCancelled?: boolean;
};
const VISITS: Visit[] = [
  {
    token: 1,
    patient: ASHA.name,
    visit: 'New visit',
    feePaise: 30_000,
    paidPaise: 30_000,
  },
  {
    token: 2,
    patient: LONG_NAME.name,
    visit: 'New visit',
    feePaise: 30_000,
    paidPaise: 0,
  },
  { token: 3, patient: 'Kiran Sample', visit: 'Follow-up', feePaise: 0, paidPaise: 0 },
  {
    token: 4,
    patient: 'Mohan Testcase',
    visit: 'New visit',
    feePaise: 30_000,
    paidPaise: 0,
    isCancelled: true,
  },
];
const COLUMNS: Column<Visit>[] = [
  { header: 'Patient', cell: ({ patient }) => patient },
  { header: 'Token', cell: ({ token }) => token, isNumber: true },
  { header: 'Visit', cell: ({ visit }) => visit },
  { header: 'Fee', cell: ({ feePaise }) => formatINR(feePaise), isNumber: true },
  {
    header: 'Status',
    cell: ({ feePaise, paidPaise, isCancelled = false }) => (
      <BillStatusBadge
        bill={{
          status: isCancelled ? 'cancelled' : 'issued',
          onIpdAccount: false,
          paidPaise,
          balancePaise: feePaise - paidPaise,
        }}
      />
    ),
  },
];
const TAKEN = [
  { mode: 'Cash', count: 14, paise: 816_800 },
  { mode: 'UPI', count: 9, paise: 539_050 },
  { mode: 'Card', count: 0, paise: 0 },
];

export function Tables() {
  return (
    <>
      <Specimen
        name="List that opens a record"
        code="DataTable"
        use="The whole row can be pressed. The open one is blue, and a cancelled one is crossed out."
      >
        <PageFrame>
          <div className="-my-px">
            <DataTable
              caption="Visits of the day"
              columns={COLUMNS}
              rows={VISITS}
              rowKey={({ token }) => token}
              rowHref={() => '#tables'}
              isCurrent={({ token }) => token === 2}
              isStruck={({ isCancelled = false }) => isCancelled}
              empty={null}
            />
          </div>
        </PageFrame>
      </Specimen>
      <Specimen
        name="List with a total"
        code="DataTable, total"
        use="For reports. The total is the last row, below a stronger line."
      >
        <PageFrame>
          <div className="-my-px">
            <DataTable
              caption="Money taken today"
              columns={[
                { header: 'Mode', cell: ({ mode }) => mode, total: 'Total' },
                {
                  header: 'Payments',
                  cell: ({ count }) => count,
                  isNumber: true,
                  total: 23,
                },
                {
                  header: 'Amount',
                  cell: ({ paise }) => formatINR(paise),
                  isNumber: true,
                  total: formatINR(TAKEN.reduce((sum, { paise }) => sum + paise, 0)),
                },
              ]}
              rows={TAKEN}
              rowKey={({ mode }) => mode}
              empty={null}
            />
          </div>
        </PageFrame>
      </Specimen>
      {/* On a phone the two lists above already look like this. */}
      <div className="max-md:hidden">
        <Specimen
          name="The same list on a phone"
          code="DataTable, below 768 px"
          use="Each row becomes a block: the first column is its heading, and every other value has its label."
        >
          <PhoneList />
        </Specimen>
      </div>
      <Specimen
        name="Nothing in the list"
        code="DataTable, empty"
        use="The table head goes too: a message takes its place."
      >
        <DataTable
          caption="Visits of the day"
          columns={COLUMNS}
          rows={[]}
          rowKey={({ token }) => token}
          empty={
            <EmptyState title="No visits on this day">
              Choose another day, or book a visit.
            </EmptyState>
          }
        />
      </Specimen>
    </>
  );
}

/** Drawn, because the real one looks at the width of the window. */
function PhoneList() {
  const blocks = [
    { name: ASHA.name, fee: '₹300', status: 'Paid' },
    { name: 'Kiran Sample', fee: '₹0', status: 'Paid' },
  ];
  return (
    <svg
      aria-hidden="true"
      width={300}
      height={224}
      className="block rounded-lg border border-line text-body"
    >
      {blocks.map(({ name, fee, status }, i) => (
        <g key={name} transform={`translate(0 ${i * 112})`}>
          <text x={16} y={29} className="fill-ink font-semibold">
            {name}
          </text>
          <text x={16} y={58} className="fill-quiet text-small">
            Fee
          </text>
          <text x={284} y={58} textAnchor="end" className="fill-ink tabular-nums">
            {fee}
          </text>
          <text x={16} y={88} className="fill-quiet text-small">
            Status
          </text>
          <rect x={241} y={71} width={43} height={24} rx={6} className="fill-good-tint" />
          <text
            x={262.5}
            y={88}
            textAnchor="middle"
            className="fill-good text-small font-medium"
          >
            {status}
          </text>
          {i > 0 && <rect width={300} height={1} className="fill-line-soft" />}
        </g>
      ))}
    </svg>
  );
}

export function Photos() {
  return (
    <>
      <Specimen
        name="Small, in a list"
        code="PhotoStrip, thumb"
        use="The pages of one paper side by side, in their order, numbered when there is more than one. Pressing one opens it in a new tab."
      >
        <States columns={2}>
          <State label="For the desks">
            <PhotoStrip
              photos={[
                { id: 'page-1', ...prescription },
                { id: 'page-2', ...prescription },
              ]}
              label="Prescription"
              size="thumb"
              canRemove={false}
            />
          </State>
          <State label="For the owner">
            <div inert>
              <PhotoStrip
                photos={[
                  { id: 'page-1', ...prescription },
                  { id: 'page-2', ...prescription },
                ]}
                label="Prescription"
                size="thumb"
                canRemove
              />
            </div>
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Large, to compare with"
        code="PhotoStrip, column"
        use="As wide as its column, beside what was entered from it."
      >
        <div inert className="max-w-form">
          <PhotoStrip
            photos={[{ id: 'bill', ...supplierBill }]}
            label="Supplier's bill"
            size="column"
            canRemove
          />
        </div>
      </Specimen>
    </>
  );
}

export function SectionTabs() {
  return (
    <Specimen
      name="Tabs"
      code="Tabs"
      use="Below the page title. On a phone they go on in a second line, so none is hidden."
    >
      <PageFrame>
        <div inert>
          <Tabs
            label="Pharmacy"
            links={[
              // The one that is open is found by the address, which is this page.
              { href: '/style-guide', label: 'Alerts' },
              { href: '#medicines', label: 'Medicines' },
              { href: '#stock-in', label: 'Add stock' },
              { href: '#bills', label: 'Bills' },
              { href: '#register', label: 'H1 register' },
            ]}
          />
          <p className="py-5 text-quiet">The screen of the chosen tab.</p>
        </div>
      </PageFrame>
    </Specimen>
  );
}

const DAYS = [
  { label: 'Thu', value: 18_200, name: 'Thu: ₹18,200', href: '#day-thu' },
  { label: 'Fri', value: 24_600, name: 'Fri: ₹24,600', href: '#day-fri' },
  { label: 'Sat', value: 21_100, name: 'Sat: ₹21,100', href: '#day-sat' },
  { label: 'Sun', value: 0, name: 'Sun: ₹0', href: '#day-sun' },
  { label: 'Mon', value: 27_400, name: 'Mon: ₹27,400', href: '#day-mon' },
  { label: 'Tue', value: 22_800, name: 'Tue: ₹22,800', href: '#day-tue' },
  { label: 'Today', value: 13_558, name: 'Today: ₹13,558', href: '#day-today' },
];

export function Numbers() {
  return (
    <>
      <Specimen
        name="Numbers of the day"
        code="StatCards"
        use="At the top of Home. Each opens the list that it counts."
      >
        <div className="rounded-card bg-ground p-gutter">
          <StatCards
            label="Today"
            stats={[
              {
                href: '#numbers',
                label: 'OPD visits today',
                icon: 'opd',
                look: 'filled',
                value: 41,
                meter: 41 / 59,
                note: '41 of 59 tokens given',
              },
              {
                href: '#numbers',
                label: 'Fees not collected',
                icon: 'dues',
                look: 'waiting',
                value: '₹4,700',
                note: 'From 9 patients',
              },
              {
                href: '#numbers',
                label: 'You collected today',
                icon: 'money',
                value: '₹15,200',
                note: '₹9,300 in cash, ₹5,900 other',
              },
              {
                href: '#numbers',
                label: 'Admitted now',
                icon: 'ipd',
                value: 5,
                note: 'One came in today',
              },
            ]}
          />
        </div>
      </Specimen>
      <Specimen
        name="Day by day"
        code="BarChart"
        use="Today is the strong bar. Each opens its day and is named with its amount."
      >
        <div className="rounded-lg border border-line p-4 md:p-5">
          <BarChart
            caption="Collection, last 7 days"
            bars={DAYS}
            axisLabel={(value) => `₹${value / 1000}k`}
          />
        </div>
      </Specimen>
    </>
  );
}

export function Dialogs() {
  return (
    <>
      <Specimen
        name="Dialog"
        code="Dialog, DialogButtons"
        use="For one short step that belongs to the screen behind it. The way out is always there."
      >
        <DialogButton />
      </Specimen>
      <Specimen
        name="Are you sure?"
        code="ConfirmDialog"
        use="Before anything that cannot be undone. It says what will happen, and the button repeats it."
      >
        <ConfirmButton />
        <div className="mt-5 rounded-lg bg-ink/50 px-3 py-10">
          <div inert className={dialogClass}>
            <p className="mb-4 text-title font-semibold">Cancel bill OPD/26-27/000214?</p>
            <div className="space-y-5">
              <p>
                The patient gets ₹450 back. A cancelled bill stays in the list, crossed
                out.
              </p>
              <TextAreaField label="Reason" />
              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                <Button variant="danger">Cancel the bill</Button>
                <Button>Go back</Button>
              </div>
            </div>
          </div>
        </div>
      </Specimen>
    </>
  );
}
