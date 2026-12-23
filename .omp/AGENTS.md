# YACMS

Yet Another Clinic Management System: doctors and OPD slots, patients, receipts, and OPD, IPD, pharmacy and lab billing for a small Indian clinic. A public template: no clinic's name, letters or colours outside `clinic.config.ts`.

[docs/spec.md](../docs/spec.md) sections 2 to 6 are binding. Why the stack looks like this: [docs/decisions](../docs/decisions).

## Commands

- `npm run dev`: the app on port 3000. Without `DATABASE_URL` it uses PGlite in `.data/pglite` and migrates it on first use. `next dev`, `next build` and `next start` also read `.env.local`.
- `npm run check`: typecheck, lint, format check and all Vitest tests. One file: `npx vitest run tests/unit/money.test.ts`.
- `npm run build && npm run test:e2e`: Playwright in Chromium (1280 px) and WebKit (393 px), against `next start` on port 3210 with a fresh, seeded database in `.data/e2e`. Build again after every change. One file, one browser: `npx playwright test opd --project webkit`.
- `SHOTS=1 npx playwright test screens`: a picture of every screen at every width, in `artifacts/screens`. Normal runs leave it out. The list of screens is `tests/e2e/screens.ts`, which the accessibility check uses too: add every new screen there.
- `LIVE_BASE_URL=https://... npx playwright test live-smoke`: the smoke test against a deployed clinic, with the logins in `E2E_USER_<ROLE>` and `E2E_PW_<ROLE>`. It registers a patient and makes a bill there, so never run it on a clinic in use.
- On macOS, clicks in WebKit fail while the screen is locked. Unlock it, or run the tests in Playwright's Linux container.
- `npm run format`: Prettier.
- `npm run db:generate -- --name <what>`: writes a migration to `drizzle/` after a change to `src/db/schema.ts`.
- `npm run db:migrate`: applies migrations to `DATABASE_URL_UNPOOLED`, else `DATABASE_URL`, else PGlite in `PGLITE_DIR` or `.data/pglite`.
- `npm run seed:demo`: fills an unused clinic with a made-up one (`scripts/demo`). It does nothing unless `DEMO_BANNER=1`, all four `DEMO_PW_OWNER`, `DEMO_PW_FRONTDESK`, `DEMO_PW_PHARMACY` and `DEMO_PW_LAB` are set, and there are no patients or staff yet. Every Vercel build runs it.
- Tests on a real Postgres, needed to prove anything about concurrency:
  `docker run -d --name clinic-pg -e POSTGRES_PASSWORD=pg -p 54329:5432 postgres:17`, then
  `TEST_DATABASE_URL=postgres://postgres:pg@localhost:54329/postgres npm test`.

## Conventions

- `src/domain` is pure: no database, no network. `src/services` holds every database write. `@/` is `src/`.
- Money is integer paise, in `*_paise` columns and `*Paise` names. Use `src/domain/money.ts` and `computeBill`; never do rupee arithmetic by hand.
- "Today", bill dates and report days are India time: `istDate()` and `istDayRange()`, never `toISOString()` or the server's clock zone.
- Errors staff may see are the classes in `src/domain/errors.ts`, in plain words.
- `logAudit` takes the transaction of the change it records. Detail holds ids and amounts only.
- Database tests call `createTestDb()` from `tests/helpers/db.ts`, one per file, and close it. PGlite has a single connection, so it cannot show a race.
- Drizzle wraps database errors: the constraint name is on `error.cause.constraint`.
- A migration creates the one `clinic_settings` row, so code may rely on it. Update it; never insert or delete it.
- After the first release, schema changes only add tables or nullable columns, because migrations run before the new code is live. Never edit a migration that is on `main`.
- Node 24 on Vercel and in CI. The docs for the installed Next.js version are in `node_modules/next/dist/docs/`.
- No clinic name, ID prefix or accent colour outside `clinic.config.ts` (first values, also of the demo, and pages that open without a login) and `clinic_settings` (everything signed in, printed or sent). Tests must pass with any config. Accent classes: `accent`, `accent-dark`, `tint`.

## Building a screen

Look: [docs/decisions/0002-layout.md](../docs/decisions/0002-layout.md). Reuse `src/components` before writing markup; the bill page (`src/app/(app)/bills/[id]`) is a full example. The layout gives the top bar, the page width, `loading`, `error` and `not-found`.

### Page

```tsx
export const metadata: Metadata = { title: 'New OPD visit' };

export default async function NewVisitPage({ searchParams }: Props) {
  const actor = await requirePermission('appointment.manage'); // first line; else "Not allowed"
  const doctors = await listDoctors(await getDb(), actor);
  return (
    <>
      <PageHeader title="New OPD visit" />
      <VisitForm doctors={doctors} />
    </>
  );
}
```

- The permission is the one in `src/app/(app)/nav.ts`; `tests/unit/pages-guarded.test.ts` opens every page as every role.
- `[id]`: `idParam((await params).id)`, then `await orNotFound(getThing(db, actor, id))` (`src/auth/page-access.ts`).
- Preselect a patient with `?patient=<id>`: load it, pass `toPatientHit(patient)` to the form.
- White cards are `Panel`. Columns collapse below `md` (768 px). One primary button per screen.
- A client file (`'use client'`) exports components and hooks only. A server component that imports a constant or helper from it gets an empty stand-in, without an error.

### Form

```tsx
'use client';
const requestId = useRequestId(); // for createBill, discharge, payment, refund, stock in
const [patient, setPatient] = useState<PatientHit | null>(null);
const [discount, setDiscount] = useState(NO_DISCOUNT);
const [payments, setPayments] = useState(ONE_PAYMENT);
const { bill, error } = previewBill(lines, discount.amount, taxed);
const form = useForm(saveVisit, {
  getInput: () => ({
    requestId,
    patientId: patient?.id,
    discount: discount.amount,
    discountReason: discount.reason,
    payments: paymentsInput(payments, bill.totalPaise),
  }),
});
<form onSubmit={form.onSubmit}>
  <PatientPicker value={patient} onChange={setPatient} error={form.errors.patientId} />
  <BillSummary bill={bill} label="Fee to collect" />
  <DiscountFields
    value={discount}
    onChange={setDiscount}
    error={error ?? form.errors.discount}
    reasonError={form.errors.discountReason}
  />
  <PaymentFields
    duePaise={bill.totalPaise}
    value={payments}
    onChange={setPayments}
    errors={form.errors}
  />
  <FormError state={form.state} />
  <SubmitButton isPending={form.isPending} sticky>
    Book and collect fee
  </SubmitButton>
</form>;
```

- The action is an `authedAction` in `actions.ts` beside the page. Schema parts are in `src/domain/form-schemas.ts`: `requestIdSchema`, `idSchema`, `rupeesSchema` (required amount, typed rupees to paise), `optionalRupeesSchema` (empty is zero), `z.array(paymentSchema)`, `reasonSchema`. End with `redirect()`, or `refresh()` from `next/cache` to stay on the page.
- Money boxes are `MoneyInput` and hold text; send the text. `typedPaise` and `moneyText` (`money-text.ts`) convert for live totals.
- Fields: `TextField`, `SelectField`, `TextAreaField`, `PasswordField`, `ChoiceCards` (2 to 7 choices; `selectOnPhone` for doctors). Mark what may stay empty with `optional`. No `required` attribute: the server's message is shown next to the field.
- `SearchBox` finds any record while typing; its route is `export const POST = searchRoute(...)` (`src/app/api/search-route.ts`). Not `GET`: what is typed would end up in the hosting's request log.
- Patients: `RegisterPatientForm` (asks "Already registered?" by itself) and `PatientFields` with `patientSchema` for editing.
- `TakePaymentButton` and `RefundButton` take `target={{ billId }}` or, for deposits, `target={{ admissionId }}`. `ConfirmDialog` is for anything that cannot be undone; `withReason` adds the reason.

### Lists, dates, print

- `DataTable` with `empty={<EmptyState …>}` that says what to do next. Bills show `BillStatusBadge`; other states `StatusBadge`.
- `DateFilter` puts days in the address; read them with `dayParam(searchParams.date)`. Show days and times with `formatDay`, `formatTime` and `formatDateTime` (`format.ts`), which also has the names of roles, modes and bill types.
- `SectionLinks` in a section's `layout.tsx` are its tabs.
- A print page is `<PrintPage back="/ipd/1"><PaperSheet>…</PaperSheet></PrintPage>` with the parts in `document.tsx`. Chrome that must not print has `print:hidden`.

### End-to-end spec

One file per area in `tests/e2e`, with `test` and `expect` from `./fixtures`: `test.use({ role: 'front_desk' })` signs `page` in, `openAs('owner')` opens a second window, `unique('Asha')` makes a name nobody else has. A browser error such as a blocked script fails the test.

Both browsers and all files run at once against one database. Register your own patients, never count rows of a whole list, and expect other tests' money in the reports. PGlite is slow: wait for what appears, never for a time or `networkidle`.

Seeded by `scripts/seed-e2e.ts` (users and bill ids in `tests/e2e/seed-data.ts`):

- Clinic "Example Clinic", pharmacy "Example Pharmacy", no GST numbers.
- Every weekday 10:00 to 13:00: Dr Test One (limit 3, Rs 500, follow-up Rs 200) and Dr Test Two (limit 20, Rs 500, follow-up Rs 0). Share 70%.
- OPD: Dressing 500, Injection 100, ECG 300, Nebulisation 150, Suturing 800. IPD: Room 1500, Nursing 500, Doctor visit 700 (doctor fee), IV fluids 250, Oxygen 400. Lab: Complete blood count 300, Blood sugar 80, Thyroid profile 550, Lipid profile 600, Urine routine 120.
- Medicines, packs of 10 at Rs 100: Paracetamol 500 (batch PCM-A expires in 60 days, then PCM-B), Cetirizine 10 (expired only), Cough syrup (5 bottles, reorder at 20), Azithromycin 500 (Schedule H1).
- Patients Asha Example (9800000001) and Ravi Sample (9800000002). Per browser: `seeded` bills in every state, an admitted patient with a deposit and a discharged one, all read-only outside `bill.spec.ts`; the admitted `Ward Sample <browser>`, whose account any spec may add to; and `seeded.roundStay`, the stay of `Round Sample <browser>` since three days ago with yesterday's charges (room, nursing at Rs 400, doctor visit), for `ipd.spec.ts` only.
