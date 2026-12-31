import Link from 'next/link';
import { BillPane } from '@/app/(app)/bills/bill-pane';
import { Button, LinkButton, linkClass, TextButton } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { DateFilter } from '@/components/date-filter';
import {
  FieldError,
  FieldGrid,
  SelectField,
  TextAreaField,
  TextField,
} from '@/components/field';
import { MODE_CHOICES } from '@/components/format';
import type { IconName } from '@/components/icon';
import { inputClass } from '@/components/input-class';
import { PasswordField } from '@/components/password-field';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import {
  CollectDemo,
  DoctorChoice,
  MoneyStates,
  PaymentDemo,
  SearchStates,
} from './live';
import { BILL } from './samples';
import { Specimen, State, States } from './specimen';

const BUTTONS: {
  variant: 'primary' | 'secondary' | 'soft' | 'danger' | 'quiet';
  name: string;
  use: string;
  words: string;
  working: string;
  icon: IconName;
}[] = [
  {
    variant: 'primary',
    name: 'Main button',
    use: 'The next step of a screen or dialog, and the only blue button on it.',
    words: 'New visit',
    working: 'Saving…',
    icon: 'add',
  },
  {
    variant: 'secondary',
    name: 'Other button',
    use: 'Everything else a screen offers, such as printing or going back.',
    words: 'Print',
    working: 'Printing…',
    icon: 'print',
  },
  {
    variant: 'soft',
    name: 'Soft button',
    use: 'For the one next step in a row of a list, such as "Collect", and nowhere else.',
    words: 'Collect',
    working: 'Saving…',
    icon: 'dues',
  },
  {
    variant: 'danger',
    name: 'Careful button',
    use: 'For what takes something away: cancelling, refunding, removing. It always asks first.',
    words: 'Remove',
    working: 'Removing…',
    icon: 'remove',
  },
  {
    variant: 'quiet',
    name: 'Quiet button',
    use: 'For what can be changed in every row of a list, where borders would be too much.',
    words: 'Edit',
    working: 'Saving…',
    icon: 'edit',
  },
];

export function Buttons() {
  return (
    <>
      {BUTTONS.map(({ variant, name, use, words, working, icon }) => (
        <Specimen key={variant} name={name} code={`Button, ${variant}`} use={use}>
          <States columns="small">
            <State label="Normal">
              <Button variant={variant}>{words}</Button>
            </State>
            <State label="Under the mouse">
              <Button variant={variant} data-force="hover">
                {words}
              </Button>
            </State>
            <State label="Reached with Tab">
              <Button variant={variant} data-force="focus">
                {words}
              </Button>
            </State>
            <State label="Off">
              <Button variant={variant} disabled>
                {words}
              </Button>
            </State>
            <State label="Working">
              <Button variant={variant} disabled aria-busy>
                {working}
              </Button>
            </State>
            <State label="With an icon">
              <Button variant={variant} icon={icon}>
                {words}
              </Button>
            </State>
          </States>
        </Specimen>
      ))}
      <Specimen
        name="Button in a row"
        code="Button, little"
        use="Lower than the others, so that the row keeps its height. On a phone or tablet it is as tall as any other."
      >
        <States columns="small">
          <State label="Soft">
            <Button size="little" variant="soft">
              Collect
            </Button>
          </State>
          <State label="Other">
            <Button size="little">Print</Button>
          </State>
          <State label="Off">
            <Button size="little" variant="soft" disabled>
              Collect
            </Button>
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Button of the front page"
        code="Button, large"
        use="For the two ways on from the page that presents the app, and nowhere else."
      >
        <States columns="small">
          <State label="Main">
            <Button size="large" variant="primary">
              Try the demo
            </Button>
          </State>
          <State label="Other">
            <Button size="large">Put it online</Button>
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Button of a form"
        code="SubmitButton"
        use="As wide as the form. It goes off while saving, so a second press cannot make a second bill."
      >
        <States columns={2}>
          <State label="Normal">
            <SubmitButton>Book and collect ₹300</SubmitButton>
          </State>
          <State label="Working">
            <SubmitButton isPending>Book and collect ₹300</SubmitButton>
          </State>
        </States>
      </Specimen>
    </>
  );
}

export function Links() {
  return (
    <>
      <Specimen name="Link in a text" code="linkClass" use="For going to another screen.">
        <States columns={3}>
          <State label="Normal">
            <p className="py-2">
              Asha Example still owes ₹150.{' '}
              <Link href="#links" className={linkClass}>
                See the bill
              </Link>
            </p>
          </State>
          <State label="Under the mouse">
            <p className="py-2">
              <Link href="#links" className={linkClass} data-force="hover">
                See the bill
              </Link>
            </p>
          </State>
          <State label="Reached with Tab">
            <p className="py-2">
              <Link href="#links" className={linkClass} data-force="focus">
                See the bill
              </Link>
            </p>
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Small action"
        code="TextButton, LinkButton"
        use="An action beside something looks like a link. A link that is the next step looks like a button."
      >
        <States columns={2}>
          <State label="An action that looks like a link">
            <TextButton>Add discount</TextButton>
          </State>
          <State label="A link that looks like a button">
            <LinkButton href="#links" icon="back">
              Back to the bill
            </LinkButton>
          </State>
        </States>
      </Specimen>
    </>
  );
}

const SPECIALITIES = (
  <>
    <option>General Medicine</option>
    <option>Paediatrics</option>
    <option>Orthopaedics</option>
  </>
);

export function Fields() {
  return (
    <>
      <Specimen
        name="Text"
        code="TextField"
        use="For anything short: a name, a phone number, a room."
      >
        <States>
          <State label="Empty">
            <TextField label="Full name" />
          </State>
          <State label="Filled">
            <TextField label="Full name" defaultValue="Asha Example" />
          </State>
          <State label="Longer than the box">
            <TextField
              label="Full name"
              defaultValue="Lakshmi Venkatanarasimharajuvaripeta Subrahmanyeswari Placeholder"
            />
          </State>
          <State label="Typing in it">
            <TextField label="Full name" defaultValue="Asha" data-force="focus" />
          </State>
          <State label="With a hint">
            <TextField
              label="Phone number"
              hint="10 digits, without +91"
              defaultValue="9000000028"
              inputMode="tel"
            />
          </State>
          <State label="May stay empty">
            <TextField label="Address" optional />
          </State>
          <State label="Wrong">
            <TextField
              label="Phone number"
              defaultValue="90000"
              inputMode="tel"
              error="Enter all 10 digits of the phone number."
            />
          </State>
          <State label="Wrong, typing in it">
            <TextField
              label="Phone number"
              defaultValue="90000"
              inputMode="tel"
              error="Enter all 10 digits of the phone number."
              data-force="focus"
            />
          </State>
          <State label="Something just happened">
            <TextField label="PIN code" defaultValue="411001" status="Pune" />
          </State>
          <State label="Off">
            <TextField label="Patient ID" defaultValue="PT-000028" disabled />
          </State>
          <State label="For a day">
            <TextField label="Date of birth" type="date" defaultValue="1992-03-14" />
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Short boxes side by side"
        code="FieldGrid"
        use="Two in a row, each half as wide as the form. On a phone only numbers stay side by side."
      >
        <States columns={2}>
          <State label="One below the other on a phone">
            <FieldGrid>
              <TextField label="Next of kin" defaultValue="Mahesh Specimen" />
              <TextField label="Phone number" defaultValue="9000000031" inputMode="tel" />
            </FieldGrid>
          </State>
          <State label="Side by side on a phone too">
            <FieldGrid onPhone>
              <TextField label="Packs" defaultValue="10" inputMode="numeric" />
              <TextField label="Units in a pack" defaultValue="15" inputMode="numeric" />
            </FieldGrid>
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Longer text"
        code="TextAreaField"
        use="For a sentence or more, such as a reason."
      >
        <States>
          <State label="Empty">
            <TextAreaField label="Notes" optional />
          </State>
          <State label="Wrong">
            <TextAreaField label="Reason" error="Write the reason." />
          </State>
          <State label="Off">
            <TextAreaField label="Notes" defaultValue="Allergic to penicillin" disabled />
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Pick from a list"
        code="SelectField"
        use="For eight answers or more. With fewer, show them all as choices."
      >
        <States>
          <State label="Chosen">
            <SelectField label="Speciality">{SPECIALITIES}</SelectField>
          </State>
          <State label="Wrong">
            <SelectField label="Speciality" error="Choose the speciality.">
              <option>Choose</option>
              {SPECIALITIES}
            </SelectField>
          </State>
          <State label="Off">
            <SelectField label="Speciality" disabled>
              {SPECIALITIES}
            </SelectField>
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Amount"
        code="MoneyInput"
        use="Always in rupees. A comma or paise may be typed, or left out."
      >
        <MoneyStates />
      </Specimen>
      <Specimen
        name="Password"
        code="PasswordField"
        use="With a button to show what was typed."
      >
        <States columns={2}>
          <State label="Filled">
            <PasswordField
              label="New password"
              defaultValue="made-up-password"
              hint="At least 10 characters"
              autoComplete="off"
            />
          </State>
          <State label="Wrong">
            <PasswordField
              label="Repeat the password"
              defaultValue="made-up"
              error="The two passwords are not the same."
              autoComplete="off"
            />
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Days on screen"
        code="DateFilter"
        use="Above a list or report. Choosing a day in the calendar shows it at once."
      >
        <div inert>
          <States columns={2}>
            <State label="One day">
              <DateFilter action="/style-guide" date="2026-12-23" />
            </State>
            <State label="From one day to another">
              <DateFilter action="/style-guide" from="2026-12-01" to="2026-12-23" />
            </State>
          </States>
        </div>
      </Specimen>
    </>
  );
}

const VISITS = [
  { value: 'new', label: 'New visit', end: '₹300' },
  { value: 'follow', label: 'Follow-up', end: '₹0' },
];
const SEXES = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
];

export function Choices() {
  return (
    <>
      <Specimen
        name="One of a few"
        code="ChoiceCards"
        use="For two to seven answers, of which exactly one is right."
      >
        <States columns="wide">
          <State label="One below the other, or a list on a phone">
            <DoctorChoice />
          </State>
          <State label="Short words in one row">
            <ChoiceCards
              legend="Payment mode"
              look="tiles"
              choices={MODE_CHOICES}
              defaultValue="cash"
            />
          </State>
          <State label="With a price">
            <ChoiceCards
              legend="Visit"
              columns={2}
              choices={VISITS}
              defaultValue="follow"
            />
          </State>
          <State label="Three side by side">
            <ChoiceCards legend="Sex" columns={3} choices={SEXES} defaultValue="female" />
          </State>
          <State label="Nothing chosen yet">
            <ChoiceCards legend="Sex" columns={3} choices={SEXES} />
          </State>
          <State label="Wrong">
            <ChoiceCards
              legend="Sex"
              columns={3}
              choices={SEXES}
              error="Choose male, female or other."
            />
          </State>
        </States>
      </Specimen>
      <Specimen
        name="Tick"
        code="TickBox"
        use="For yes or no, and for lists where several may be chosen, such as lab tests."
      >
        <States>
          <State label="Not ticked">
            <TickBox label="Doctor is on leave" />
          </State>
          <State label="Ticked">
            <TickBox label="Doctor is on leave" defaultChecked />
          </State>
          <State label="With a price">
            <TickBox label="Complete blood count" end="₹350" defaultChecked />
          </State>
          <State label="With a hint">
            <TickBox
              label="Schedule H1 medicine"
              hint="Asks for the prescriber at every sale"
            />
          </State>
          <State label="With its own box">
            <TickBox label="Nursing" end="₹500" defaultChecked>
              <span className="-my-px -mr-px w-20 shrink-0">
                <input
                  aria-label="Days of nursing"
                  inputMode="numeric"
                  defaultValue="2"
                  className={`${inputClass} text-right tabular-nums`}
                />
              </span>
            </TickBox>
          </State>
          <State label="Reached with Tab">
            <TickBox label="Oxygen, one hour" end="₹0" data-force="focus" />
          </State>
          <State label="Off">
            <TickBox label="Ambulance" end="₹1,200" disabled />
          </State>
          <State label="Off and ticked">
            <TickBox label="Room, one day" end="₹1,500" disabled defaultChecked />
          </State>
          <State label="Wrong">
            <fieldset
              aria-label="Lab tests"
              aria-invalid
              aria-describedby="tests-error"
              className="space-y-2"
            >
              <TickBox label="Complete blood count" end="₹350" />
              <TickBox label="Blood sugar" end="₹80" />
              <FieldError id="tests-error">Choose at least one test.</FieldError>
            </fieldset>
          </State>
          <State label="A long name">
            <TickBox
              label="Minor procedure room, with nursing and all material that is used"
              end="₹3,000"
            />
          </State>
        </States>
      </Specimen>
    </>
  );
}

export function Search() {
  return (
    <Specimen
      name="Find a patient or medicine"
      code="SearchBox, PatientLines"
      use="Arrow keys move in the list, Enter picks, Escape closes it. A single match is already marked."
    >
      <SearchStates />
    </Specimen>
  );
}

export function Payment() {
  return (
    <>
      <Specimen
        name="Collect"
        code="CollectButton"
        use="The one way to take a fee or a balance, from every list and every bill. Try it: nothing is saved here."
      >
        <CollectDemo />
      </Specimen>
      <Specimen
        name="Discount, part payment and change"
        code="BillSummary, DiscountFields, PaymentFields, CashCheck"
        use="The rest of that window, and of the form for a new visit or sale. Try it: remove the discount, split the payment, or type the cash the patient gives."
      >
        <PaymentDemo />
      </Specimen>
      <Specimen
        name="A saved bill"
        code="BillPane"
        use="Beside the OPD list, beside pending payments and on the bill itself, always in this order. The next step is blue; what is rarely needed comes last."
      >
        <div inert data-card className="card max-w-auth">
          <div className="card-body page-blocks">
            <BillPane actor={{ id: 1, role: 'owner', name: 'Omkar Example' }} view={BILL}>
              <Button variant="danger">Cancel bill</Button>
            </BillPane>
          </div>
        </div>
      </Specimen>
    </>
  );
}
