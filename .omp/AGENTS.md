# YACMS

Yet Another Clinic Management System: doctors and OPD slots, patients, receipts, and OPD, IPD, pharmacy and lab billing for a small Indian clinic. A public template: no clinic's name, letters or colours outside `clinic.config.ts`.

[docs/spec.md](../docs/spec.md) sections 2 to 6 are binding. Why the stack looks like this: [docs/decisions](../docs/decisions).

## Commands

- `npm run dev`: the app on port 3000. Without `DATABASE_URL` it uses PGlite in `.data/pglite` and migrates it on first use. `next dev`, `next build` and `next start` also read `.env.local`.
- `npm run check`: typecheck, lint, format check and all Vitest tests. One file: `npx vitest run tests/unit/money.test.ts`.
- `npm run build && npm run test:e2e`: Playwright in Chromium (1280 px) and WebKit (393 px), against `next start` with a fresh, seeded database in `.data/e2e`. It takes four ports from `E2E_PORT` (default 3210), so two copies can be tested at once. The other servers are for the projects `setup` (`setup.spec.ts`, second port, a clinic nobody has set up, with `SETUP_CODE`), `demo` (`demo-public.spec.ts`, third port, a public demo) and `locked` with `locked-phone` (`locked.spec.ts`, fourth port, where only the owner bills, `.data/e2e-locked`). Build again after every change. One file, one browser: `npx playwright test opd --project webkit`.
- `SHOTS=1 npx playwright test screens`: a picture of every screen at every width, in `artifacts/screens`. Normal runs leave it out. The list of screens is `tests/e2e/screens.ts`, which the accessibility, frame and size checks use too: add every new screen there.
- `LIVE_BASE_URL=https://... npx playwright test live-smoke`: the smoke test against a deployed clinic, with the logins in `E2E_USER_<ROLE>` and `E2E_PW_<ROLE>`. It registers a patient and makes a bill there, so never run it on a clinic in use.
- `LIVE_BASE_URL=https://... npm run live-product`: every job of every role, the doctor's as well, on a deployed demo or a copy of a clinic, with the same logins, on a laptop and a phone. It uses up bill and receipt numbers, so never run it on a clinic in use. `LIVE_PRIVATE=1` keeps no picture, trace or screen text: always on a copy of real data, and it makes WebKit several times faster. One run at a time; `-- --project webkit -g pharmacy` runs one role on one device. All jobs are done even if one fails, and each failed one leaves a picture and a trace in `test-results`. `SHOTS=1` keeps the last screen of every job in `artifacts/live`. Its records have "Smoke" in their name; doctors, prices, medicines and logins are taken off the lists again. Words of the screens that may change stand at the top of `tests/e2e/live-product-steps.ts`.
- `LIVE_LOCK_OK=1 LIVE_BASE_URL=https://... npx playwright test live-locked --project chromium`: leaves all billing to the owner for a few seconds, looks at what each desk still sees, and puts the switch back. It makes no bill and takes no number, but the staff cannot bill meanwhile. If it was killed, look at the switch in Settings, Staff.
- On macOS, clicks in WebKit fail while the screen is locked. Unlock it, or run the tests in Playwright's Linux container.
- `npm run format`: Prettier.
- `npm run db:generate -- --name <what>`: writes a migration to `drizzle/` after a change to `src/db/schema.ts`.
- `npm run db:migrate`: applies migrations to `DATABASE_URL_UNPOOLED`, else `DATABASE_URL`, else PGlite in `PGLITE_DIR` or `.data/pglite`.
- `npm run seed:demo`: fills an unused clinic with a made-up one (`scripts/demo`). It does nothing unless `DEMO_BANNER=1`, all five `DEMO_PW_OWNER`, `DEMO_PW_FRONTDESK`, `DEMO_PW_PHARMACY`, `DEMO_PW_LAB` and `DEMO_PW_DOCTOR` are set, and there are no patients or staff yet. With `DEMO_PUBLIC=1` it erases the demo and fills it again, and fails without the other settings. Every Vercel build runs it.
- `scripts/build.ts`: the `next build` of Vercel (`vercel-build`). It derives `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` from `DATABASE_URL` when it is not set.
- `NEW_USER_PASSWORD=... npm run user:create -- --username <name> --name "<full name>" --role <role>`: a login without the app. A doctor needs `--doctor-id <n>`, the number in the address of the doctor's page in Settings.
- A database without a login opens `/setup`, which asks for `SETUP_CODE` (at least 8 characters).
- Tests on a real Postgres, needed to prove anything about concurrency:
  `docker run -d --name clinic-pg -e POSTGRES_PASSWORD=pg -p 54329:5432 postgres:17`, then
  `TEST_DATABASE_URL=postgres://postgres:pg@localhost:54329/postgres npm test`.

## Conventions

- `src/domain` is pure: no database, no network. `src/services` holds every database write. `@/` is `src/`.
- Money is integer paise, in `*_paise` columns and `*Paise` names. Use `src/domain/money.ts` and `computeBill`; never do rupee arithmetic by hand. `formatINR` writes a minus that no line can break after; tests write `formatINR(-120_00)`, not `-₹120`.
- "Today", bill dates and report days are India time: `istDate()` and `istDayRange()`, never `toISOString()` or the server's clock zone.
- Errors staff may see are the classes in `src/domain/errors.ts`, in plain words.
- `logAudit` takes the transaction of the change it records. Detail holds ids and amounts only.
- Database tests call `createTestDb()` from `tests/helpers/db.ts`, one per file, and close it. PGlite has a single connection, so it cannot show a race.
- Drizzle wraps database errors: the constraint name is on `error.cause.constraint`.
- A migration creates the one `clinic_settings` row, so code may rely on it. Update it; never insert or delete it.
- After the first release, schema changes only add tables or nullable columns, because migrations run before the new code is live. Never edit a migration that is on `main`.
- Node 24 on Vercel and in CI. The docs for the installed Next.js version are in `node_modules/next/dist/docs/`.
- No clinic name, ID prefix or accent colour outside `clinic.config.ts` (first values, also of the demo, and the accent colours) and `clinic_settings` (names and ID prefix in use). Pages that open without a login show the saved name, and fall back to the config only without a database. Tests must pass with any config. Accent classes: `accent`, `accent-dark`, `tint`.

## Assistant links

- Code: `src/assistant`, `src/services/assistant-links.ts`, `src/app/api/assistant`, `src/app/(app)/settings/assistants`. See [docs/assistant-link.md](../docs/assistant-link.md).
- A new tool needs an area check and a row in the abuse list (`docs/spec.md` section 6 and that file).
- `prepare` must never call `createPatient`: a rollback does not give the patient number back.

## Building a screen

Look: [docs/decisions/0004-workbench-design-system.md](../docs/decisions/0004-workbench-design-system.md), and `/style-guide`, which shows the tokens, parts and kinds of page. Reuse `src/components` before writing markup. The layout in `src/app/(app)` gives the menu, the header, `loading`, `error` and `not-found`.

### Page

Every signed-in screen returns one `Page` (`src/components/page.tsx`) and nothing around it.

```tsx
export const metadata: Metadata = { title: 'Doctors' };

export default async function DoctorsPage() {
  const actor = await requirePermission('settings.manage'); // first line; else "Not allowed"
  const doctors = await listDoctors(await getDb(), actor);
  return (
    <Page title="Doctors" actions={<AddDoctorButton />}>
      <DataTable
        caption="Doctors"
        rows={doctors}
        rowKey={(doctor) => doctor.id}
        rowHref={(doctor) => `/settings/doctors/${doctor.id}`}
        columns={[{ header: 'Doctor', cell: (doctor) => doctor.name }]}
        empty={<EmptyState title="No doctors yet">Add the first doctor.</EmptyState>}
      />
    </Page>
  );
}
```

| Kind of screen           | Build it with                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| List                     | `Page` with `filters`, a `DataTable`                                                               |
| List with details beside | `<Page flush>`, `<Split mode="sheet" listHref hint pane>`                                          |
| Form                     | `<Page width="form">`: `Panel`s, and the main button below them                                    |
| Form with a total beside | `<Page flush>`, `<form>` around `<Split mode="stack" pane>`                                        |
| Record                   | `Page` with `back`; `flush` and `Split` when it has a side pane (`paneFirst`: above it on a phone) |
| Paper                    | `<PrintPage title back>` around the paper, a `PaperSheet about` (`document.tsx`)                   |
| Message                  | `MessagePage`                                                                                      |

- Other `Page` props: `subtitle`, `badge`, `tabs`, `actions` for this screen's own buttons, and `menu` for the menu entry to mark where the address does not start with it (a bill's type). Without `flush` the blocks get their margin and gap.
- A form on a page that reads its address needs `key={formKey(await searchParams)}` (`src/components/form-key.ts`). Without it the form keeps the patient before.
- The permission is the one in `src/app/(app)/nav.ts`. `[id]`: `idParam((await params).id)`, then `await orNotFound(getThing(db, actor, id))` (`src/auth/page-access.ts`). `?patient=<id>`: pass `toPatientHit(patient)` to the form.
- One primary button per screen; that of the header then turns white by itself. `EmptyState` takes its one button as `action`. A client file (`'use client'`) exports components and hooks only: a server component that imports a constant from it gets an empty stand-in, without an error.

### Sizes and colours

The `@theme` block of `src/app/globals.css` is the whole scale. The lint rule `style/no-drift` (`eslint-rules/no-drift.mjs`) rejects, in `src/app` and `src/components`, arbitrary values and properties (`w-[13px]`), hex colours, and Tailwind's own colours and text sizes (`text-gray-500`, `text-sm`). When something is missing, add a named token there, or an `@utility`. Icons come from `<Icon name="…" />` only.

### Forms, lists, dates

- `useForm(action, { getInput })`, with `useRequestId()` for `createBill`, discharge, payment, refund and stock in. The action is an `authedAction` in `actions.ts` beside the page; schema parts are in `src/domain/form-schemas.ts`. End with `redirect()`, or `refresh()` from `next/cache`.
- Fields: `TextField`, `SelectField`, `TextAreaField`, `PasswordField`, `ChoiceCards` (`selectOnPhone` for doctors), `MoneyInput` (holds text; `typedPaise` and `moneyText` in `money-text.ts`). Mark what may stay empty with `optional`. No `required` attribute. Short boxes stand two in a row in a `FieldGrid`. A passing message goes in `status`, beside the label, where nothing moves for it.
- `FormError` and `SubmitButton` end a form: in the pane where there is a total, else below the cards. `sticky` keeps the button in reach on a phone, except where an amount must be seen first (discharge). Where it takes money it gets the `payments` of the input, and shows the amount and mode above itself there.
- `autoFocus` goes on a shared field, never on a control of your own: `useAutoFocus` keeps it out of the server's HTML, where Safari would take the cursor from someone who types elsewhere. An effect that moves the focus when a form opens asks `isTypingElsewhere` first.
- An existing bill beside something is `BillPane` (`src/app/(app)/bills/bill-pane.tsx`), so it looks the same everywhere. A label with an amount is `AmountLine`.
- Money on a bill: `PatientPicker`, `BillSummary`, `DiscountFields`, `PaymentFields` with `paymentsInput`. `TakePaymentButton` and `RefundButton` take `target={{ billId }}` or `target={{ admissionId }}`. `ConfirmDialog` is for what cannot be undone.
- `SearchBox` routes are `export const POST = searchRoute(...)` (`src/app/api/search-route.ts`), never `GET`: the text would reach the request log. Patients: `RegisterPatientForm`, and `PatientFields` with `patientSchema` to edit.
- Lists take `empty={<EmptyState …>}` that says what to do next; `BillStatusBadge` for bills, else `StatusBadge`. Red is for errors, expired and out of stock; money still to come is amber.
- A row opens with `rowHref`, or with `opensDialog` and a button with `rowLinkClass` as its first cell; no blue link then. A blue link in a cell goes somewhere else than the row. Money columns show ₹0; a missing phone is left out of a person's line, and "Not given" in a list of details.
- `DateFilter` puts days in the address (`dayParam` reads them). Format with `format.ts`. `Tabs` go in `Page tabs`.

### A new route

1. Add it with its permission to `ROUTES` in `nav.ts` (and to `MENU` there only for a new menu line).
2. Add a screen to `SCREENS` in `tests/e2e/screens.ts`; a page outside `ROUTES` also goes in `OTHER_ROUTES`.

Then `tests/unit/pages-guarded.test.ts` opens it as every role and `tests/unit/screens-cover-routes.test.ts` fails without a screen. In the browsers, `a11y.spec.ts`, `tokens.spec.ts` (only token sizes, no amount over two lines) and `shell.spec.ts` (menu, header and title in the same place as on Home, for `ROUTES`) go over it.

### End-to-end spec

One file per area in `tests/e2e`, with `test` and `expect` from `./fixtures`: `test.use({ role: 'front_desk' })` signs `page` in, `openAs('owner')` opens a second window, `unique('Asha')` makes a name nobody else has. A browser error such as a blocked script fails the test.

Both browsers and all files run at once against one database. Register your own patients, never count rows of a whole list, and expect other tests' money in the reports. PGlite is slow: wait for what appears, never for a time or `networkidle`.

Seeded by `scripts/seed-e2e.ts` (users and bill ids in `tests/e2e/seed-data.ts`):

- Clinic "Example Clinic", pharmacy "Example Pharmacy", no GST numbers, a review link. Five logins; `doctor` signs for Dr Test One.
- Every weekday 10:00 to 13:00: Dr Test One (limit 3, Rs 500, follow-up Rs 200) and Dr Test Two (limit 20, Rs 500, follow-up Rs 0). Share 70%.
- OPD: Dressing 500, Injection 100, ECG 300, Nebulisation 150, Suturing 800. IPD: Room 1500, Nursing 500, Doctor visit 700 (doctor fee), IV fluids 250, Oxygen 400. Lab: Complete blood count 300, Blood sugar 80, Thyroid profile 550, Lipid profile 600, Urine routine 120.
- Medicines, packs of 10 at Rs 100: Paracetamol 500 (batch PCM-A expires in 60 days, then PCM-B), Cetirizine 10 (expired only), Cough syrup (5 bottles, reorder at 20), Azithromycin 500 (Schedule H1).
- Patients Asha Example (9800000001) and Ravi Sample (9800000002). Per browser: `seeded` bills in every state, an admitted patient with a deposit and a discharged one, all read-only outside `bill.spec.ts`; the admitted `Ward Sample <browser>`, whose account any spec may add to; and `seeded.roundStay`, the stay of `Round Sample <browser>` since three days ago with yesterday's charges (room, nursing at Rs 400, doctor visit), for `ipd.spec.ts` only; `seeded.longStay` (`Long Stay Sample <browser>`, 25 charges over five days); and under Dr Test One `seeded.draftStay` (`Summary Sample <browser>`, a draft summary) and `seeded.signedStay` (`Signed Sample <browser>`, discharged, summary signed).
- With `E2E_STAFF_BILLING=off` the seed turns "only the owner bills" on, after making the bills.
