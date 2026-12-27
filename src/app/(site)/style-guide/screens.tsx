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

const TEMPLATES: { name: string; code: string; use: string; drawing: ReactNode }[] = [
  {
    name: 'List',
    code: 'Page, filters',
    use: 'Patients, bills, medicines. Filters above, one row for each.',
    drawing: (
      <>
        <Box x={88} y={30} width={44} height={12} />
        <Box x={138} y={30} width={44} height={12} />
        <Rows width={240} />
      </>
    ),
  },
  {
    name: 'List with details beside it',
    code: 'Split, sheet',
    use: 'OPD and Pending payments: work through the list without leaving it.',
    drawing: (
      <>
        <Box x={88} y={30} width={44} height={12} />
        <Box x={138} y={30} width={44} height={12} />
        <Rows width={150} current={2} />
        <rect x={230} y={24} width={90} height={176} className="fill-page" />
        <rect x={230} y={24} width={1} height={176} className="fill-line" />
        <Bar x={240} y={36} width={50} strong />
        <Bar x={240} y={48} width={64} />
        <Box x={240} y={64} width={70} height={36} />
        <Main x={240} y={110} width={70} />
      </>
    ),
  },
  {
    name: 'Form',
    code: 'Page, form',
    use: 'Registering a patient, settings. One column, read from top to bottom.',
    drawing: (
      <>
        <FormBoxes width={130} />
        <Main x={88} y={148} width={130} />
      </>
    ),
  },
  {
    name: 'Form with a total beside it',
    code: 'Split, stack',
    use: 'New visit, new sale, new lab bill: the amount is always in view.',
    drawing: (
      <>
        <FormBoxes width={124} />
        <rect x={226} y={24} width={94} height={176} className="fill-page" />
        <rect x={226} y={24} width={1} height={176} className="fill-line" />
        <Bar x={236} y={38} width={34} />
        <Bar x={290} y={38} width={20} strong />
        <Bar x={236} y={52} width={28} />
        <Bar x={294} y={52} width={16} strong />
        <Box x={236} y={68} width={35} height={14} />
        <Box x={275} y={68} width={35} height={14} />
        <Main x={236} y={96} width={74} />
      </>
    ),
  },
  {
    name: 'Record',
    code: 'Page',
    use: 'One patient, bill or stay: what it is first, what happened below. On a phone, the pane of a bill stands above its lines (paneFirst).',
    drawing: (
      <>
        <Box x={88} y={36} width={106} height={44} />
        <Box x={202} y={36} width={106} height={44} />
        <Bar x={96} y={46} width={44} strong />
        <Bar x={96} y={58} width={70} />
        <Bar x={210} y={46} width={44} strong />
        <Bar x={210} y={58} width={56} />
        <Rows y={94} count={4} width={240} />
      </>
    ),
  },
  {
    name: 'Paper',
    code: 'PrintPage',
    use: 'The bill as it will be printed, with the Print button above it.',
    drawing: (
      <>
        <rect x={74} y={48} width={246} height={152} className="fill-page" />
        <Main x={270} y={30} width={40} height={12} />
        <rect
          x={150}
          y={56}
          width={98}
          height={144}
          className="fill-surface stroke-line-strong"
        />
        <Bar x={160} y={68} width={40} strong />
        <rect x={160} y={78} width={78} height={1} className="fill-ink" />
        {[90, 102, 114].map((y) => (
          <g key={y}>
            <Bar x={160} y={y} width={44} />
            <Bar x={226} y={y} width={12} />
          </g>
        ))}
        <rect x={160} y={128} width={78} height={1} className="fill-ink" />
        <Bar x={206} y={136} width={32} strong />
      </>
    ),
  },
  {
    name: 'Message',
    code: 'MessagePage',
    use: 'Not found, not allowed, something went wrong: what happened, and one way on.',
    drawing: (
      <>
        <rect x={88} y={36} width={218} height={62} rx={4} className="fill-page" />
        <Bar x={167} y={46} width={60} strong />
        <Bar x={152} y={58} width={90} />
        <Main x={177} y={73} width={40} />
      </>
    ),
  },
];

export function Templates() {
  return (
    <ul className="mt-12 grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
      {TEMPLATES.map(({ name, code, use, drawing }) => (
        <li key={name}>
          <svg
            aria-hidden="true"
            viewBox="0 0 320 200"
            className="w-full rounded-lg border border-line bg-surface"
          >
            <rect width={74} height={200} className="fill-menu" />
            <rect x={10} y={8} width={8} height={8} rx={2} className="fill-accent" />
            {[28, 42, 56, 70, 84].map((y) => (
              <rect
                key={y}
                x={10}
                y={y}
                width={40}
                height={4}
                rx={2}
                className="fill-menu-line"
              />
            ))}
            <Bar x={88} y={10} width={36} strong />
            <Box x={218} y={6} width={54} height={12} />
            <Main x={276} y={6} width={34} height={12} />
            <rect x={74} y={24} width={246} height={1} className="fill-line" />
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

/** A card or a box to fill in. */
function Box(at: At & { height: number }) {
  return <rect {...at} rx={2} className="fill-surface stroke-line-strong" />;
}

/** The main button. */
function Main({ height = 14, ...at }: At & { height?: number }) {
  return <rect {...at} height={height} rx={3} className="fill-accent" />;
}

function FormBoxes({ width }: { width: number }) {
  return [38, 72, 106].map((y) => (
    <g key={y}>
      <Bar x={88} y={y} width={30} />
      <Box x={88} y={y + 9} width={width} height={16} />
    </g>
  ));
}

type RowsProps = { y?: number; width: number; count?: number; current?: number };

function Rows({ y = 50, width, count = 7, current }: RowsProps) {
  return (
    <>
      <rect x={75} y={y} width={width + 5} height={12} className="fill-page" />
      {Array.from({ length: count }, (_, i) => {
        const top = y + 12 + i * 18;
        return (
          <g key={top}>
            {i === current && (
              <rect x={75} y={top} width={width + 5} height={18} className="fill-tint" />
            )}
            <Bar x={88} y={top + 7} width={width * 0.32} strong />
            <Bar x={88 + width * 0.42} y={top + 7} width={width * 0.2} />
            <Bar x={88 + width * 0.8} y={top + 7} width={width * 0.1} />
            <rect
              x={75}
              y={top + 18}
              width={width + 5}
              height={1}
              className="fill-line-soft"
            />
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

/** Quiet, so that the white sheets stand out. A phone has no room for it. */
function PaperTable({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-6 overflow-hidden md:rounded-lg md:bg-page md:p-6 xl:flex-row">
      {children}
    </div>
  );
}
