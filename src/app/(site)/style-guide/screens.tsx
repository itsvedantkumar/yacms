import type { ReactNode } from 'react';
import { BillDocument } from '@/components/bill-document';
import {
  Facts,
  PaperFooter,
  PaperSheet,
  patientFacts,
  SellerHeader,
} from '@/components/document';
import { PaymentDocument } from '@/components/payment-document';
import { BILL, CANCELLED_BILL, DEPOSIT, RECEIPT, STAY_BILL } from './samples';
import { Specimen } from './specimen';

type Template = {
  name: string;
  code: string;
  use: string;
  drawing: ReactNode;
  /** Without the menu and the header. */
  isOutside?: boolean;
};

const TEMPLATES: Template[] = [
  {
    name: 'Home',
    code: 'StatCards, Split aside',
    use: 'The numbers of the day, then the work of the day and what is good to know beside it.',
    drawing: (
      <>
        <Card x={66} y={44} width={57} height={28} isFilled />
        {[129, 192, 255].map((x) => (
          <g key={x}>
            <Card x={x} y={44} width={57} height={28} />
            <Bar x={x + 6} y={51} width={24} />
            <Bar x={x + 6} y={60} width={18} strong />
          </g>
        ))}
        <Rows x={66} y={80} width={168} count={6} />
        <Rows x={240} y={80} width={72} count={3} />
        <Rows x={240} y={149} width={72} count={2} />
      </>
    ),
  },
  {
    name: 'List',
    code: 'Page, DataTable',
    use: 'Patients, bills, medicines. Tabs and filters above, one row for each.',
    drawing: (
      <>
        <Track />
        <Rows x={66} y={62} width={246} count={7} />
      </>
    ),
  },
  {
    name: 'List with details beside it',
    code: 'Split, sheet',
    use: 'OPD and Pending payments: work through the list without leaving it.',
    drawing: (
      <>
        <Track />
        <Rows x={66} y={62} width={162} count={7} current={2} />
        <Card x={234} y={62} width={78} height={92} />
        <Bar x={242} y={72} width={44} strong />
        <Bar x={242} y={83} width={56} />
        <Bar x={242} y={100} width={24} />
        <Bar x={286} y={100} width={18} strong />
        <Main x={242} y={130} width={62} />
      </>
    ),
  },
  {
    name: 'Form',
    code: 'Page, form',
    use: 'Registering a patient, settings. One column, read from top to bottom.',
    drawing: (
      <>
        <FormCard x={66} y={44} width={150} count={2} />
        <FormCard x={66} y={114} width={150} count={1} />
        <Main x={66} y={161} width={150} />
      </>
    ),
  },
  {
    name: 'Form with a total beside it',
    code: 'Split, stack',
    use: 'New visit, new sale, new lab bill: the amount is always in view.',
    drawing: (
      <>
        <FormCard x={66} y={44} width={162} count={2} />
        <FormCard x={66} y={114} width={162} count={2} />
        <Card x={234} y={44} width={78} height={96} />
        <Bar x={242} y={54} width={28} />
        <Bar x={284} y={54} width={20} strong />
        <Bar x={242} y={66} width={22} />
        <Bar x={288} y={66} width={16} strong />
        <Box x={242} y={84} width={29} height={14} />
        <Box x={275} y={84} width={29} height={14} />
        <Main x={242} y={114} width={62} />
      </>
    ),
  },
  {
    name: 'Record',
    code: 'Page person, Split aside',
    use: 'One patient, bill or stay: who it is first, what happened below, what comes next beside it.',
    drawing: (
      <>
        <Card x={66} y={28} width={246} height={34} />
        <circle cx={84} cy={45} r={10} className="fill-avatar-2" />
        <Bar x={102} y={38} width={56} strong />
        <Bar x={102} y={48} width={80} />
        <Box x={274} y={38} width={30} height={14} />
        <Rows x={66} y={70} width={162} count={3} />
        <Rows x={66} y={142} width={162} count={2} />
        <Card x={234} y={70} width={78} height={52} />
        <Bar x={242} y={80} width={30} strong />
        <Main x={242} y={98} width={62} />
        <Rows x={234} y={130} width={78} count={2} />
      </>
    ),
  },
  {
    name: 'Two things to compare',
    code: 'Split, compare',
    use: 'A photo of a paper, and beside it what was entered from it.',
    drawing: (
      <>
        <Card x={66} y={44} width={120} height={148} />
        <rect x={74} y={52} width={104} height={132} rx={3} className="fill-line-soft" />
        {[64, 78, 92, 106, 120].map((y) => (
          <Bar key={y} x={84} y={y} width={y % 4 ? 60 : 80} />
        ))}
        <Rows x={192} y={44} width={120} count={6} />
      </>
    ),
  },
  {
    name: 'Paper',
    code: 'PrintPage',
    use: 'The bill as it will be printed, with the Print button above it.',
    drawing: (
      <>
        <Main x={278} y={27} width={34} height={12} />
        <rect
          x={138}
          y={48}
          width={104}
          height={152}
          className="fill-surface stroke-line-strong"
        />
        <Bar x={148} y={60} width={40} strong />
        <rect x={148} y={70} width={84} height={1} className="fill-ink" />
        {[82, 94, 106].map((y) => (
          <g key={y}>
            <Bar x={148} y={y} width={48} />
            <Bar x={220} y={y} width={12} />
          </g>
        ))}
        <rect x={148} y={120} width={84} height={1} className="fill-ink" />
        <Bar x={200} y={128} width={32} strong />
      </>
    ),
  },
  {
    name: 'Message',
    code: 'MessagePage',
    use: 'Not found, not allowed, something went wrong: what happened, and one way on.',
    drawing: (
      <>
        <Card x={66} y={44} width={246} height={64} />
        <Bar x={159} y={55} width={60} strong />
        <Bar x={144} y={67} width={90} />
        <Main x={169} y={82} width={40} />
      </>
    ),
  },
  {
    name: 'Outside the menu',
    code: 'CardPage',
    use: 'Signing in, setting up and a link that does not work: the clinic’s name and one card.',
    isOutside: true,
    drawing: (
      <>
        <rect x={128} y={26} width={12} height={12} rx={3} className="fill-accent" />
        <Bar x={146} y={30} width={46} strong />
        <FormCard x={105} y={48} width={110} count={2} extra={26} />
        <Main x={113} y={114} width={94} />
      </>
    ),
  },
];

export function Templates() {
  return (
    <ul className="mt-12 grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
      {TEMPLATES.map(({ name, code, use, drawing, isOutside }) => (
        <li key={name}>
          <svg
            aria-hidden="true"
            viewBox="0 0 320 200"
            className="w-full rounded-card border border-line-strong bg-ground"
          >
            {!isOutside && <Frame />}
            {drawing}
          </svg>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="font-semibold">{name}</h3>
            <span className="text-small text-quiet">{code}</span>
          </div>
          <p className="mt-0.5 text-quiet">{use}</p>
        </li>
      ))}
    </ul>
  );
}

/** The menu, the header and the title. */
function Frame() {
  return (
    <>
      <rect width={56} height={200} className="fill-surface" />
      <rect x={56} width={1} height={200} className="fill-line" />
      <rect x={8} y={8} width={10} height={10} rx={3} className="fill-accent" />
      <Bar x={22} y={11} width={24} strong />
      <rect x={5} y={27} width={46} height={11} rx={3} className="fill-tint" />
      {[30, 44, 58, 72, 92, 106].map((y) => (
        <Bar key={y} x={10} y={y} width={y % 4 ? 26 : 32} />
      ))}
      <Box x={66} y={6} width={92} height={13} />
      <circle cx={305} cy={12.5} r={7} className="fill-avatar-4" />
      <Bar x={66} y={30} width={48} strong />
    </>
  );
}

type At = { x: number; y: number; width: number };

/** A line of text. */
function Bar({ strong = false, ...at }: At & { strong?: boolean }) {
  return (
    <rect
      {...at}
      height={5}
      rx={2}
      className={strong ? 'fill-ink' : 'fill-line-strong'}
    />
  );
}

function Card({ isFilled = false, ...at }: At & { height: number; isFilled?: boolean }) {
  return (
    <rect
      {...at}
      rx={5}
      className={isFilled ? 'fill-accent' : 'fill-surface stroke-line'}
    />
  );
}

/** A box to fill in, or a white button. */
function Box(at: At & { height: number }) {
  return <rect {...at} rx={3} className="fill-surface stroke-line-strong" />;
}

/** The main button. */
function Main({ height = 14, ...at }: At & { height?: number }) {
  return <rect {...at} height={height} rx={3} className="fill-accent" />;
}

/** The parts of a `Tabs`, the first one chosen. */
function Track() {
  return (
    <>
      <rect x={66} y={42} width={118} height={14} rx={4} className="fill-track" />
      <rect x={68} y={44} width={36} height={10} rx={3} className="fill-surface" />
      <Bar x={74} y={46.5} width={24} strong />
      <Bar x={112} y={46.5} width={24} />
      <Bar x={150} y={46.5} width={24} />
    </>
  );
}

function FormCard({
  x,
  y,
  width,
  count,
  extra = 0,
}: At & {
  count: number;
  /** Room below the boxes, for a button. */
  extra?: number;
}) {
  return (
    <>
      <Card {...{ x, y, width }} height={8 + count * 28 + extra} />
      {Array.from({ length: count }, (_, i) => (
        <g key={i}>
          <Bar x={x + 8} y={y + 8 + i * 28} width={30} />
          <Box x={x + 8} y={y + 16 + i * 28} width={width - 16} height={13} />
        </g>
      ))}
    </>
  );
}

/** A card with the name of the list and its rows. */
function Rows({ x, y, width, count, current }: At & { count: number; current?: number }) {
  return (
    <>
      <Card {...{ x, y, width }} height={16 + count * 16} />
      <Bar x={x + 8} y={y + 6} width={width * 0.24} />
      {Array.from({ length: count }, (_, i) => {
        const top = y + 16 + i * 16;
        return (
          <g key={top}>
            {i === current && (
              <rect x={x} y={top} width={width} height={16} className="fill-tint" />
            )}
            <rect x={x} y={top} width={width} height={1} className="fill-line" />
            <Bar x={x + 8} y={top + 6} width={width * 0.36} strong />
            <Bar x={x + width * 0.8} y={top + 6} width={width * 0.12} />
          </g>
        );
      })}
    </>
  );
}

export function Paper() {
  return (
    <>
      <Specimen
        name="Bill and receipt"
        code="BillDocument, PaymentDocument, PaperSheet"
        use="What the patient takes home, or sees on the phone through a shared link."
      >
        <PaperTable>
          <BillDocument view={BILL} />
          <PaymentDocument view={RECEIPT} />
        </PaperTable>
      </Specimen>
      <Specimen
        name="Papers of a stay"
        code="PaperSheet, quarter"
        use="Deposit receipt, refund voucher, interim bill and final bill. The A4 sheet is cut in four before printing, and a long bill goes on with the next small sheet."
      >
        <PaperTable>
          <PaymentDocument view={DEPOSIT} />
          <BillDocument view={STAY_BILL} />
        </PaperTable>
      </Specimen>
      <Specimen
        name="Whole sheet"
        code="PaperSheet, full"
        use="For the discharge summary, which is read by the next doctor and needs the room."
      >
        <PaperTable>
          <PaperSheet size="full">
            <SellerHeader seller={STAY_BILL.seller} title="Discharge summary" />
            <Facts facts={patientFacts(STAY_BILL.patient)} />
            <h3 className="border-t border-black pt-4 text-paper-strong font-bold">
              Diagnosis
            </h3>
            <p className="mt-1">
              What the patient takes home stands here, in the words of the doctor. The
              lines are longer than on other papers, and the text is as large.
            </p>
            <PaperFooter
              by={`Printed by ${STAY_BILL.createdByName}`}
              seller={STAY_BILL.seller}
            />
          </PaperSheet>
        </PaperTable>
      </Specimen>
      <Specimen
        name="Cancelled bill"
        code="BillDocument, cancelled"
        use="The large word is seen from across the desk, so nobody pays on it."
      >
        <PaperTable>
          <BillDocument view={CANCELLED_BILL} />
        </PaperTable>
      </Specimen>
    </>
  );
}

/** On the ground of the page, side by side where they fit. */
function PaperTable({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-6 overflow-hidden xl:flex-row">
      {children}
    </div>
  );
}
