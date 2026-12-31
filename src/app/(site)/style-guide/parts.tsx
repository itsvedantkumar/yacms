import { Avatar, PersonCell } from '@/components/avatar';
import { BarChart } from '@/components/bar-chart';
import { Button, LinkButton, linkButtonClass } from '@/components/button';
import { type Column, DataTable } from '@/components/data-table';
import { DemoStrip } from '@/components/demo-banner';
import { dialogClass } from '@/components/dialog-class';
import { EmptyState } from '@/components/empty-state';
import { TextAreaField } from '@/components/field';
import { ageAndSex } from '@/components/format';
import { Meter } from '@/components/meter';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { PhotoStrip } from '@/components/photo-strip';
import { Segments } from '@/components/segments';
import { StatCards } from '@/components/stat';
import { BillStatusBadge, StatusBadge, type Tone } from '@/components/status-badge';
import { Tabs } from '@/components/tabs';
import { formatINR } from '@/domain/money';
import prescription from '../../../../scripts/demo/photos/prescription.webp';
import supplierBill from '../../../../scripts/demo/photos/supplier-bill.webp';
import {
  ConfirmButton,
  DialogButton,
  FormErrorStates,
  QueueChoice,
  ToastButton,
} from './live';
import { ASHA, LONG_NAME, PATIENTS } from './samples';
import { Specimen, State, States } from './specimen';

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
        <ul className="grid card grid-cols-2 gap-6 p-gutter md:grid-cols-4">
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
        <ul className="grid card grid-cols-2 gap-6 p-gutter md:grid-cols-3">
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

const STAFF = [
  'Asha Example',
  'Dr Demo One',
  'Meera Specimen',
  'Kiran Sample',
  'Farhan Placeholder',
  'Lalit Testcase',
];

export function People() {
  return (
    <>
      <Specimen
        name="Initials"
        code="Avatar"
        use='Without "Dr". Each person keeps the same one of six colours. The name always stands beside them.'
      >
        <States columns="wide">
          <State label="In a list">
            <div className="flex flex-wrap gap-3">
              {STAFF.map((name, id) => (
                <Avatar key={name} id={id} name={name} />
              ))}
            </div>
          </State>
          <State label="In the header, and at the head of a person's own page">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar id={2} name="Meera Specimen" size="lg" />
              <Avatar id={1} name={ASHA.name} size="xl" />
            </div>
          </State>
        </States>
      </Specimen>
      <Specimen
        name="A person in a list"
        code="PersonCell"
        use="In every list whose first column is a person. On a phone the initials make room for the name."
      >
        <States>
          {PATIENTS.map((patient) => (
            <State
              key={patient.id}
              label={patient === LONG_NAME ? 'A long name' : 'Usual'}
            >
              <PersonCell {...patient} below={ageAndSex(patient)} />
            </State>
          ))}
        </States>
      </Specimen>
    </>
  );
}

export function Messages() {
  return (
    <>
      <Specimen
        name="Done"
        code="useToast"
        use="At the bottom right, for ten seconds, or for as long as someone points at it. For what was done, never for what went wrong."
      >
        <ToastButton />
      </Specimen>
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
        <States columns={2} onGround>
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
        use="Above the pages that open without a login, and never in a real clinic. Signed in, the menu says it below the name."
      >
        <States columns={2}>
          <State label="A demo of one clinic">
            <DemoStrip />
          </State>
          <State label="The public demo">
            <DemoStrip isPublic />
          </State>
        </States>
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
      <States columns={2} onGround>
        <State label="With a title">
          <Panel title="Next of kin">
            <p>Mahesh Specimen</p>
            <p className="text-quiet">Brother, 90000 00031</p>
          </Panel>
        </State>
        <State label="Without one, where the page says it already">
          <Panel>
            <p>Nobody can book a removed doctor. Old bills and reports keep the name.</p>
          </Panel>
        </State>
        <State label="With a few quiet words">
          <Panel title="Where today’s money came from" note="So far">
            <p className="mb-2 flex justify-between gap-4">
              OPD fees <span className="font-semibold tabular-nums">₹15,200</span>
            </p>
            <Meter part={0.36} />
          </Panel>
        </State>
        <State label="With a button, and rows from edge to edge">
          <Panel
            isFlush
            title="Weekly sittings"
            actions={<Button icon="add">Add</Button>}
          >
            <ul>
              {['Monday', 'Wednesday'].map((day) => (
                <li
                  key={day}
                  className="flex h-row items-center justify-between gap-4 border-t border-line px-gutter"
                >
                  <span className="font-medium">{day}</span>
                  <span className="tabular-nums">10:00 am to 1:00 pm</span>
                </li>
              ))}
            </ul>
          </Panel>
        </State>
      </States>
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
  {
    header: 'Patient',
    cell: ({ token, patient }) => <PersonCell id={token} name={patient} />,
  },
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
        use="The whole row can be pressed. The open one is tinted, and a cancelled one is crossed out."
      >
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
      </Specimen>
      <Specimen
        name="List with a name"
        code="DataTable, title, note, actions, more"
        use="Where a screen has more than one card, each says what it holds. The way to the rest stands below the rows."
      >
        <DataTable
          caption="Latest bills"
          title="Latest bills"
          note="From earlier days"
          actions={<Button icon="print">Print list</Button>}
          more={
            <a href="#tables" className={linkButtonClass}>
              See all
            </a>
          }
          columns={COLUMNS.filter(({ header }) => header !== 'Token')}
          rows={VISITS.slice(0, 2)}
          rowKey={({ token }) => token}
          empty={null}
        />
      </Specimen>
      <Specimen
        name="List with a total"
        code="DataTable, total"
        use="For reports. The total is the last row, below a stronger line."
      >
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
    <svg aria-hidden="true" width={300} height={224} className="block card text-body">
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
          <rect
            x={238}
            y={71}
            width={46}
            height={24}
            rx={12}
            className="fill-good-tint"
          />
          <text
            x={261}
            y={88}
            textAnchor="middle"
            className="fill-good text-small font-medium"
          >
            {status}
          </text>
          {i > 0 && <rect width={300} height={1} className="fill-line" />}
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
    <>
      <Specimen
        name="Tabs"
        code="Tabs"
        use="Between the screens of one part of the app, below the page title. On a phone they go on in a second line, so none is hidden."
      >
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
        </div>
      </Specimen>
      <Specimen
        name="Links with a count"
        code="Segments"
        use="For the doctors of a day. The words after the name say how full the day is. On a phone it is a list to choose from."
      >
        <div inert>
          <Segments
            label="Doctors"
            current="true"
            selectOnPhone
            links={[
              { href: '#one', label: 'Dr Demo One', end: '3 of 20', isCurrent: true },
              { href: '#two', label: 'Dr Demo Two', end: 'Full', isCurrent: false },
              { href: '#three', label: 'Dr Demo Three', end: 'Away', isCurrent: false },
            ].map((link) => ({ ...link, endText: link.end }))}
          />
        </div>
      </Specimen>
      <Specimen
        name="Filter"
        code="SegmentChoice"
        use="For what is on the screen already, so nothing loads. Inside a card the track is paler. On a phone it is a list; only few and short words may stay a track there. Try it."
      >
        <Panel title="Today’s tokens">
          <QueueChoice />
        </Panel>
      </Specimen>
    </>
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
        use="At the top of Home. Each opens the list that it counts. The first is filled, and what is still to come has an amber icon."
      >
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
      </Specimen>
      <Specimen
        name="Part of a whole"
        code="Meter"
        use="Below words that say the same, such as the tokens a doctor has given."
      >
        <States>
          {[
            { words: '0 of 12', part: 0 },
            { words: '16 of 20', part: 16 / 20 },
            { words: 'Full, 15 of 15', part: 1 },
          ].map(({ words, part }) => (
            <State key={words} label={words}>
              <Meter part={part} />
            </State>
          ))}
        </States>
      </Specimen>
      <Specimen
        name="Day by day"
        code="BarChart"
        use="Today is the strong bar. Each opens its day and is named with its amount."
      >
        <Panel title="Money collected" note="Last 7 days">
          <BarChart
            caption="Collection, last 7 days"
            bars={DAYS}
            axisLabel={(value) => (value ? `₹${value / 1000}k` : '₹0')}
          />
        </Panel>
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
        <div className="mt-5 rounded-card bg-ink/45 px-3 py-10">
          <div inert className={`mx-auto max-w-dialog ${dialogClass}`}>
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
