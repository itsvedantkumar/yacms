import { AmountLine } from '@/components/amount-line';
import { PersonCell } from '@/components/avatar';
import { Button } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { TextField } from '@/components/field';
import { Panel } from '@/components/panel';
import { Split } from '@/components/split';
import { StatusBadge } from '@/components/status-badge';
import { ASHA, PATIENTS } from './samples';
import { Specimen } from './specimen';

const MODES = [
  {
    name: 'A list and its details',
    code: 'Split, sheet',
    use: 'The details stay in view while the list scrolls. Without room they take the place of the list, with a way back.',
    example: (
      <>
        <div className="stacked:hidden">
          <Split
            mode="sheet"
            listHref="#columns"
            hint="Choose a patient to see more here."
            pane={<OwedByAsha />}
          >
            <PatientTable currentId={ASHA.id} />
          </Split>
        </div>
        {/* The way back would scroll this page to its top. */}
        <div className="hidden stacked:block">
          <PatientTable />
        </div>
      </>
    ),
  },
  {
    name: 'Nothing chosen yet',
    code: 'Split, sheet without a pane',
    use: 'A hint keeps the place, so that the list does not jump. Without room it is left out.',
    example: (
      <Split
        mode="sheet"
        listHref="#columns"
        hint="Choose a patient to see more here."
        pane={null}
      >
        <PatientTable />
      </Split>
    ),
  },
  {
    name: 'A form and its total',
    code: 'Split, stack',
    use: 'The total and the main button are always in view. Without room they stand below the form.',
    example: (
      <Split mode="stack" pane={<OwedByAsha />}>
        <Panel title="Patient" className="space-y-5">
          <TextField label="Name" defaultValue={ASHA.name} />
          <TextField label="Phone number" defaultValue="9000000028" />
        </Panel>
      </Split>
    ),
  },
  {
    name: 'Work, and what is good to know',
    code: 'Split, aside',
    use: 'Home and the page of a patient. The narrower column has cards of its own and scrolls with the page.',
    example: (
      <Split
        mode="aside"
        pane={
          <>
            <Panel title="Pending payments" note="From earlier days">
              <PersonCell id={ASHA.id} name={ASHA.name} below="OPD bill, 19 Dec 2026" />
            </Panel>
            <Panel title="Details">
              <p>90000 00028</p>
              <p className="text-quiet">12 Sample Road, Exampleville</p>
            </Panel>
          </>
        }
      >
        <PatientTable />
      </Split>
    ),
  },
  {
    name: 'Two halves to compare',
    code: 'Split, compare',
    use: 'A photo at the left or above, and beside it what was entered from it.',
    example: (
      <Split
        mode="compare"
        pane={
          <>
            <h4 className="text-title font-semibold">Supplier’s bill</h4>
            <div className="h-48 rounded-md bg-line-soft" />
          </>
        }
      >
        <PatientTable />
      </Split>
    ),
  },
];

/** Each in a box that is as wide as the `Page` around it would be. */
export function Columns() {
  return MODES.map(({ name, code, use, example }) => (
    <Specimen key={name} name={name} code={code} use={use}>
      <div inert className="@container/main">
        {example}
      </div>
    </Specimen>
  ));
}

function OwedByAsha() {
  return (
    <>
      <div>
        <p className="text-title font-semibold">{ASHA.name}</p>
        <p className="mb-2 text-quiet">{ASHA.uhid}</p>
        <StatusBadge tone="warn">Unpaid</StatusBadge>
      </div>
      <AmountLine label="Total" paise={30_000} isStrong />
      <Button variant="primary">Collect ₹300</Button>
    </>
  );
}

function PatientTable({ currentId }: { currentId?: number }) {
  return (
    <DataTable
      caption="Patients"
      columns={[
        {
          header: 'Patient',
          cell: ({ id, name }) => <PersonCell id={id} name={name} />,
        },
        {
          header: 'Patient ID',
          className: 'whitespace-nowrap',
          cell: ({ uhid }) => uhid,
        },
      ]}
      rows={PATIENTS}
      rowKey={({ id }) => id}
      rowHref={() => '#columns'}
      isCurrent={currentId ? ({ id }) => id === currentId : undefined}
      empty={null}
    />
  );
}
