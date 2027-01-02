# YACMS

Yet Another Clinic Management System: doctors and OPD slots, patients, receipts, and OPD, IPD, pharmacy and lab billing for a small Indian clinic. A public template: no clinic's name, letters or colours outside `clinic.config.ts`.

[docs/spec.md](docs/spec.md) sections 2 to 6 are binding. Why the stack looks like this: [docs/decisions](docs/decisions).

This file is for coding agents, in the template or in a clinic's own copy of it. People start at [README.md](README.md).

## Start here

- Node 24. No `node_modules` folder yet? Run `npm ci` before anything else: every command here needs it.
- `npm run dev`: the app on port 3000, with its database inside the app (nothing to install).
- Done means that you ran `npm run check` and it passes; never hand that over to the person. When it fails, fix the cause and run it again; do not stop with errors left. Its tests may print thousands of `TimeoutOverflowWarning` lines, which come from PGlite and are not a failure: wait a minute or two for the summary. A change someone can see also passes its browser test: `npm run build && npx playwright test <area> --project chromium`, where the areas are the files in `tests/e2e`. Markdown changed: `npx tsx scripts/check-docs.ts`.
- When a request leaves a detail open that is easy to change later (the choices in a list, the place of a field), take the usual one, finish the work and say what you chose. Do not stop to ask.
- Never put real patient details in a test, a picture, an issue or a commit.

| Path                                        | Holds                                              |
| ------------------------------------------- | -------------------------------------------------- |
| `clinic.config.ts`                          | The clinic's first names, ID letters and colours   |
| `src/domain`                                | Pure rules: money, dates, errors, form parts       |
| `src/services`                              | Every write of clinic records, with its permission |
| `src/db/schema.ts`, `drizzle/`              | Tables, and the migrations made from them          |
| `src/app/(app)`                             | The signed-in screens, one folder per address      |
| `src/components`                            | The parts screens are built from                   |
| `tests/unit`, `tests/services`, `tests/e2e` | Rules, database writes, browsers                   |
| `docs`                                      | The spec, the screens, the data model, going live  |

## Set up a clinic

Do it to the end: there is no password, code or account to wait for. You make up the first password or setup code yourself, and the person changes it.

It takes the clinic's name, the pharmacy's name, two to five letters that start every patient ID, and the owner's name. Where you were not told one, choose something plain (the clinic's name with "Pharmacy", its first letters, "Owner") and say what you chose. The clinic's names and the letters can be changed in Settings, Clinic; the name of a login cannot.

**On this computer**

1. `npm ci`.
2. Put the names and the letters in `clinic.config.ts`. A new database takes them from there once; after that they change only in Settings.
3. With the app stopped, make the owner's login, with a password of 10 or more characters that you make up:
   `NEW_USER_PASSWORD='…' npm run user:create -- --username owner --name "<owner's name>" --role owner`
4. `npm run dev`, and see that `http://localhost:3000/login` answers.
5. Tell the person the address, the username and the password, and write the password nowhere else. The app makes them choose their own at the first sign-in. Tell them too that `npm run dev` in this folder starts the app again: it may stop when you do.

The data is in `.data/pglite`; without that folder the clinic starts again from nothing.

**Online, for a person without a terminal.** Give them [put it online](docs/put-it-online.md): three steps in the browser, which you cannot do for them.

**Online, from a terminal where `vercel whoami` answers**

1. `vercel project create <name>`, then `vercel link --yes --project <name>`.
2. A Postgres database in Singapore, on the free plan unless told otherwise: `vercel integration add neon --name <name>-db --billing-plan free_v3 --meta region=sin1 --meta auth=false -e production --no-env-pull`. Without `-e production`, previews would change the real data too. Without the last option the online database's address lands in `.env.local`, and `npm run dev` would write to it.
3. A setup code of 8 or more characters that is not easy to guess: `vercel env add SETUP_CODE --environment production --sensitive --value '…'`.
4. `vercel deploy --prod --yes`. The build runs the checks, makes the tables and builds the site.
5. Tell the person the address and the setup code. They type the code on the setup page, the clinic's name, their own name and a password. They do it at once: until then the code is all that keeps a stranger out.
6. If they want the code kept and later improvements: `git remote rename origin upstream` when `origin` is the template, `gh repo create <name> --private --source . --push`, then `vercel git connect`.

Before real patients: [docs/going-live.md](docs/going-live.md).

## Add a field to a record

Do every step, in the order of [docs/build-order.md](docs/build-order.md), and finish with the checks under "Start here". For an optional text field on a patient:

1. `src/db/schema.ts`: a nullable column in `patients`, like `guardianName`. Then `npm run db:generate -- --name <what>` writes the migration; never write or edit one by hand.
2. `src/components/patients/patient-schema.ts`: the rule in `patientSchema`.
3. `src/components/patients/patient-fields.tsx`: `PatientDraft`, `NEW_PATIENT`, and the input in `PatientFields` (outside `short` unless the counter needs it).
4. `src/app/(app)/patients/[id]/edit/draft.ts`: the saved value into the draft.
5. `src/services/patients.ts`: `PatientDetails` and `cleanDetails`, where empty text becomes null.
6. Show it: `Details` in `src/app/(app)/patients/[id]/page.tsx`, and its words in `FIELD_WORDS` (`src/app/(app)/reports/audit/sentence.ts`) for the audit log.
7. Tests: `tests/unit/forms.test.ts`, `tests/services/patients.test.ts`, `tests/services/reports.test.ts` (the words of the audit log), `tests/e2e/patients.spec.ts`.
8. `docs/data-model.md`, and `docs/spec.md` sections 2 and 3.

A field with a fixed list of choices takes the same steps, built like `sex` and not like a text field. For a patient's language, empty when not known:

- Step 1: `export const language = pgEnum('language', ['hindi', 'english'])` beside `sex`, and the nullable column `language: language('language')`.
- Labels: `LANGUAGE_LABELS: Record<NonNullable<Patient['language']>, string>` in `src/components/format.ts`, beside `SEX_LABELS`. Use it wherever the value is shown.
- Step 2: `language: z.enum(language.enumValues, { error: 'Choose a language from the list.' }).nullable()`.
- Step 3: in `PatientDraft` it is `Language | null`, with `type Language = NonNullable<(typeof patients.$inferSelect)['language']>`, and `null` in `NEW_PATIENT`. Add it to the `Exclude` of the `text` helper, which is for typed text only. The input is a `SelectField` with `<option value="">Not known</option>` first, `value={value.language ?? ''}` and `onChange={(event) => onChange({ ...value, language: (event.target.value || null) as Language | null })}`.
- Steps 4 and 5: `language` as it is in the draft, and `input.language ?? null` in `cleanDetails`; no empty text to turn into null.

## Commands

- `npm run dev`: the app on port 3000. Without `DATABASE_URL` it uses PGlite in `.data/pglite` and migrates it on first use. `next dev`, `next build` and `next start` also read `.env.local`.
- `npm run check`: typecheck, lint, format check and all Vitest tests. One file: `npx vitest run tests/unit/money.test.ts`.
- `npm run build && npm run test:e2e`: Playwright in Chromium (1280 px) and WebKit (390 px), against `next start` with a fresh, seeded database in `.data/e2e`. It takes four ports from `E2E_PORT` (default 3210), so two copies can be tested at once. The other servers are for the projects `setup` (`setup.spec.ts`, second port, a clinic nobody has set up, with `SETUP_CODE`), `demo` (`demo-public.spec.ts`, third port, a public demo) and `locked` with `locked-phone` (`locked.spec.ts`, fourth port, where only the owner bills, `.data/e2e-locked`). Build again after every change. One file, one browser: `npx playwright test opd --project webkit`.
- `SHOTS=1 npx playwright test screens`: a picture of every screen at every width, in `artifacts/screens`. Normal runs leave it out. The list of screens is `tests/e2e/screens.ts`, which the accessibility, frame and size checks use too: add every new screen there.
- `LIVE_BASE_URL=https://... npx playwright test live-smoke`: the smoke test against a deployed clinic, with the logins in `E2E_USER_<ROLE>` and `E2E_PW_<ROLE>`. It registers a patient and makes a bill there, so never run it on a clinic in use.
- `LIVE_BASE_URL=https://... npm run live-product`: every job of every role, the doctor's as well, on a deployed demo or a copy of a clinic, with the same logins, on a laptop and a phone. It uses up bill and receipt numbers, so never run it on a clinic in use. `LIVE_PRIVATE=1` keeps no picture, trace or screen text: always on a copy of real data, and it makes WebKit several times faster. One run at a time; `-- --project webkit -g pharmacy` runs one role on one device. All jobs are done even if one fails, and each failed one leaves a picture and a trace in `test-results`. `SHOTS=1` keeps the last screen of every job in `artifacts/live`. Its records have "Smoke" in their name; doctors, prices, medicines and logins are taken off the lists again. Words of the screens that may change stand at the top of `tests/e2e/live-product-steps.ts`.
- `LIVE_LOCK_OK=1 LIVE_BASE_URL=https://... npx playwright test live-locked --project chromium`: leaves all billing to the owner for a few seconds, looks at what each desk still sees, and puts the switch back. It makes no bill and takes no number, but the staff cannot bill meanwhile. If it was killed, look at the switch in Settings, Staff.
- On macOS, clicks in WebKit fail while the screen is locked. Unlock it, or run the tests in Playwright's Linux container.
- `npm run format`: Prettier.
- `npm run db:generate -- --name <what>`: writes a migration to `drizzle/` after a change to `src/db/schema.ts`.
- `npm run db:migrate`: applies migrations to `DATABASE_URL_UNPOOLED`, else `DATABASE_URL`, else PGlite in `PGLITE_DIR` or `.data/pglite`.
- `npm run seed:demo`: fills an unused clinic with a made-up one (`scripts/demo`). It does nothing unless `DEMO_BANNER=1`, all five `DEMO_PW_OWNER`, `DEMO_PW_FRONTDESK`, `DEMO_PW_PHARMACY`, `DEMO_PW_LAB` and `DEMO_PW_DOCTOR` are set, and there are no patients or staff yet. With `DEMO_PUBLIC=1` it erases the demo and fills it again, and fails without the other settings. Every Vercel build runs it.
- `scripts/verify.ts`: the first step of `vercel-build`. It runs `npm run check`, except for a release of exactly the files that passed it on their pull request.
- `scripts/build.ts`: the `next build` of Vercel (`vercel-build`). It derives `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` from `DATABASE_URL` when it is not set.
- `NEW_USER_PASSWORD=... npm run user:create -- --username <name> --name "<full name>" --role <role>`: a login without the app. A doctor needs `--doctor-id <n>`, the number in the address of the doctor's page in Settings.
- A database without a login opens `/setup`, which asks for `SETUP_CODE` (at least 8 characters).
- Tests on a real Postgres, needed to prove anything about concurrency:
  `docker run -d --name clinic-pg -e POSTGRES_PASSWORD=pg -p 54329:5432 postgres:17`, then
  `TEST_DATABASE_URL=postgres://postgres:pg@localhost:54329/postgres npm test`.

## Conventions

- `src/domain` is pure: no database, no network. `src/services` holds every write of clinic records; sign-in writes its own in `src/auth`. `@/` is `src/`.
- Money is integer paise, in `*_paise` columns and `*Paise` names. Use `src/domain/money.ts` and `computeBill`; never do rupee arithmetic by hand. `formatINR` writes a minus that no line can break after; tests write `formatINR(-120_00)`, not `-₹120`.
- "Today", bill dates and report days are India time: `istDate()` and `istDayRange()`, never `toISOString()` or the server's clock zone.
- Errors staff may see are the classes in `src/domain/errors.ts`, in plain words.
- `logAudit` takes the transaction of the change it records. Detail holds ids, numbers, amounts, dates, reasons and the names of changed fields, never a person's details.
- Database tests call `createTestDb()` from `tests/helpers/db.ts`, one per file, and close it. PGlite has a single connection, so it cannot show a race.
- Drizzle wraps database errors: the constraint name is on `error.cause.constraint`.
- A migration creates the one `clinic_settings` row, so code may rely on it. Update it; never insert or delete it.
- After the first release, schema changes only add tables or nullable columns, because migrations run before the new code is live. Never edit a migration that is on `main`.
- Node 24 on Vercel and in CI. The docs for the installed Next.js version are in `node_modules/next/dist/docs/`.
- No clinic name, ID prefix or accent colour outside `clinic.config.ts` (first values, also of the demo, and the accent colours) and `clinic_settings` (names and ID prefix in use). Pages that open without a login show the saved name, and fall back to the config only without a database. Tests must pass with any config. Accent classes: `accent`, `accent-dark`, `tint`.

## Assistant links

- Code: `src/assistant`, `src/services/assistant-links.ts`, `src/app/api/assistant`, `src/app/(app)/settings/assistants`. See [docs/assistant-link.md](docs/assistant-link.md).
- A link adds medicines and stock, doctors, prices and new patients, and keeps photos of suppliers' bills and prescriptions (`src/services/photos.ts`, `/api/assistant/.../photos`). Prescriptions also come from the patient's page (`addPrescription`). Without the switch it reads of a patient only the name, for a number. Only `readPhoto` selects a photo's `content`.
- `LINK_AREAS` in `areas.ts` is what every link adds; `MORE_AREAS` is what the switch "Questions and visits" opens (`setLinkExtended`). Keep them apart: a link without the switch behaves as before.
- `tool.ts` has the shared parts of a tool; `answers.ts` the reading tools of the switch, `visit-changes.ts` visits, days off and patient details, `requests.ts` requests for the app (`src/services/app-requests.ts`).
- A new reading tool that shows patients calls `countNames` before it answers, and picks its fields one by one: services return phone numbers and birth dates.
- A new tool needs an area check and a row in the abuse list (`docs/spec.md` section 6 and that file).
- `prepare` must never call `createPatient`: a rollback does not give the patient number back.

## Building a screen

Look: [docs/decisions/0012-cards-and-collect.md](docs/decisions/0012-cards-and-collect.md), and `/style-guide`, which shows the tokens, parts and kinds of page. Reuse `src/components` before writing markup. The layout in `src/app/(app)` gives the menu, the bar with the patient search, the messages (`useToast`), `loading`, `error` and `not-found`.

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

| Kind of screen           | Build it with                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| List                     | `Page` with `filters`, a `DataTable`                                                                              |
| List with details beside | `Page`, `<Split mode="sheet" listHref hint pane>`                                                                 |
| Form                     | `<Page width="form">`: `Panel`s, and the main button below them                                                   |
| Form with a total beside | `Page`, `<form>` around `<Split mode="stack" pane>`                                                               |
| Record                   | `Page` with `back`, and `person` when it is about one; `Split` for a side pane (`paneFirst`: above it on a phone) |
| Home, patient            | `StatCards`, `<Split mode="aside" pane>` with cards on both sides                                                 |
| Two things to compare    | `Page`, `<Split mode="compare" pane>`                                                                             |
| Paper                    | `<PrintPage title back>` around the paper, a `PaperSheet about` (`document.tsx`)                                  |
| Message                  | `MessagePage`                                                                                                     |

- Other `Page` props: `subtitle`, `badge`, `tabs`, `actions` for the buttons beside the title, and `menu` for the menu entry to mark where the address does not start with it (a bill's type). The blocks of a page stand 20 px apart by themselves.
- Everything in a page is a card: `Panel` (`title`, `note`, `actions`, `isFlush`), `DataTable` and `EmptyState` draw one, and inside another card they do not. Columns side by side start at the variant `beside:`, which looks at the width of the page and not of the window; below it is `stacked:`.
- An empty form for the next person is opened by `<StartButton actor href isMain />`, which is not there for whoever may not open it. Labels and Alt+N are in `nav.ts`.
- A form on a page that reads its address needs `key={formKey(await searchParams)}` (`src/components/form-key.ts`). Without it the form keeps the patient before.
- The permission is the one in `src/app/(app)/nav.ts`. `[id]`: `idParam((await params).id)`, then `await orNotFound(getThing(db, actor, id))` (`src/auth/page-access.ts`). `?patient=<id>`: pass `toPatientHit(patient)` to the form.
- At most one primary button per screen; the one beside the title turns white by itself when the content has one. `EmptyState` takes its one button as `action`. A client file (`'use client'`) exports components and hooks only: a server component that imports a constant from it gets an empty stand-in, without an error.

### Sizes and colours

The `@theme` block of `src/app/globals.css` is the whole scale. The lint rule `style/no-drift` (`eslint-rules/no-drift.mjs`) rejects, in `src/app` and `src/components`, arbitrary values and properties (`w-[13px]`), hex colours, and Tailwind's own colours and text sizes (`text-gray-500`, `text-sm`). When something is missing, add a named token there, or an `@utility`. Icons come from `<Icon name="…" />` only.

### Forms, lists, dates

- `useForm(action, { getInput })`, with `useRequestId()` for `createBill`, discharge, payment, refund, stock in and stock correction. The action is an `authedAction` in `actions.ts` beside the page; schema parts are in `src/domain/form-schemas.ts`. End with `redirect()`, or `refresh()` from `next/cache`; an answer that is shown only once, such as a new password, refreshes when its window closes.
- Fields: `TextField`, `SelectField`, `TextAreaField`, `PasswordField`, `ChoiceCards` (`selectOnPhone` for doctors), `MoneyInput` (holds text; `typedPaise` and `moneyText` in `money-text.ts`). Mark what may stay empty with `optional`. No `required` attribute. Short boxes stand two in a row in a `FieldGrid`. A passing message goes in `status`, beside the label, where nothing moves for it.
- `FormError` and `SubmitButton` end a form: in the pane where there is a total, else below the cards. `sticky` keeps the button in reach on a phone, except where an amount must be seen first (discharge). Where it takes money it gets the `payments` of the input, and shows the amount and mode above itself there.
- `autoFocus` goes on a shared field, never on a control of your own: `useAutoFocus` keeps it out of the server's HTML, where Safari would take the cursor from someone who types elsewhere. An effect that moves the focus when a form opens asks `isTypingElsewhere` first.
- An existing bill beside something is `BillPane` (`src/app/(app)/bills/bill-pane.tsx`), so it looks the same everywhere. A label with an amount is `AmountLine`.
- Money on a bill: `PatientPicker`, `BillSummary`, `DiscountFields`, `PaymentFields` with `paymentsInput`. A fee or a balance is taken with `CollectButton` only (`what={{ visit, services }}`, `{{ billId, duePaise }}`, or `{{ bill, doctorId, services }}` for more items on a visit's bill; in a row `size="little" variant="soft" focusAfter="row"`), rendered only for whoever may. `TakeDepositButton` and `RefundButton` are for the rest. `ConfirmDialog` is for what cannot be undone.
- People in a list: `PersonCell`. Numbers of the day: `StatCards`. One of a few screens or doctors: `Tabs` and `Segments` (links), `SegmentChoice` (without leaving the page).
- Kept photos are shown with `PhotoStrip` (`thumb` in a list, `column` beside something); `canRemove` is `can(actor, 'photo.remove')`. A screen that takes one makes it small in the browser first (`photo-page.ts` beside the patient's page), because Vercel takes 4.5 MB a request.
- What differs between a phone in the hand and a computer on a desk, such as the camera, uses the variants `handheld:` and `desk:`, which also look at the kind of pointer. For the width alone: `phone:` and `wide:`.
- `SearchBox` routes are `export const POST = searchRoute(...)` (`src/app/api/search-route.ts`), never `GET`: the text would reach the request log. Patients: `RegisterPatientForm`, and `PatientFields` with `patientSchema` to edit.
- Lists take `empty={<EmptyState …>}` that says what to do next; `BillStatusBadge` for bills, else `StatusBadge`. Red is for errors, expired and out of stock; money still to come is amber.
- A row opens with `rowHref`, or with `opensDialog` and a button with `rowLinkClass` as its first cell; no blue link then. A blue link in a cell goes somewhere else than the row. Money columns show ₹0; a missing phone is left out of a person's line, and "Not given" in a list of details.
- `DateFilter` puts days in the address (`dayParam` reads them). Format with `format.ts`. `Tabs` go in `Page tabs`.

### A new route

1. Add it with its permission to `ROUTES` in `nav.ts` (and to `MENU` there only for a new menu line).
2. Add a screen to `SCREENS` in `tests/e2e/screens.ts`; a page outside `ROUTES` also goes in `OTHER_ROUTES`.

Then `tests/unit/pages-guarded.test.ts` opens it as every role, if it needs a permission, and `tests/unit/screens-cover-routes.test.ts` fails without a screen. In the browsers, `a11y.spec.ts`, `tokens.spec.ts` (only token sizes, no amount over two lines) and `shell.spec.ts` (menu, search and title in the same place as on Home, for `ROUTES`) go over it.

### End-to-end spec

One file per area in `tests/e2e`, with `test` and `expect` from `./fixtures`: `test.use({ role: 'front_desk' })` signs `page` in, `openAs('owner')` opens a second window, `unique('Asha')` makes a name nobody else has. A browser error in `page`, such as a blocked script, fails the test.

Both browsers and all files run at once against one database. Register your own patients, never count rows of a whole list, and expect other tests' money in the reports. PGlite is slow: wait for what appears, never for a time or `networkidle`.

Seeded by `scripts/seed-e2e.ts` (users and bill ids in `tests/e2e/seed-data.ts`):

- Clinic "Example Clinic", pharmacy "Example Pharmacy", no GST numbers, a review link. Five logins; `doctor` signs for Dr Test One.
- Every day 10:00 to 13:00: Dr Test One (limit 3, Rs 500, follow-up Rs 200) and Dr Test Two (limit 40, Rs 500, follow-up Rs 0). Share 70%.
- OPD: Dressing 500, Injection 100, ECG 300, Nebulisation 150, Suturing 800. IPD: Room 1500, Nursing 500, Doctor visit 700 (doctor fee), IV fluids 250, Oxygen 400. Lab: Complete blood count 300, Blood sugar 80, Thyroid profile 550, Lipid profile 600, Urine routine 120.
- Medicines, packs of 10 at Rs 100: Paracetamol 500 (batch PCM-A expires in 60 days, then PCM-B), Cetirizine 10 (expired only), Cough syrup (5 bottles, reorder at 20), Azithromycin 500 (Schedule H1).
- Patients Asha Example (9800000001) and Ravi Sample (9800000002). Per browser: `seeded` bills in every state, an admitted patient with a deposit and a discharged one, all read-only outside `bill.spec.ts`; the admitted `Ward Sample <browser>`, whose account any spec may add to; and `seeded.roundStay`, the stay of `Round Sample <browser>` since three days ago with yesterday's charges (room, nursing at Rs 400, doctor visit), for `ipd.spec.ts` only; `seeded.longStay` (`Long Stay Sample <browser>`, 25 charges over five days); and under Dr Test One `seeded.draftStay` (`Summary Sample <browser>`, a draft summary) and `seeded.signedStay` (`Signed Sample <browser>`, discharged, summary signed).
- A delivery of Ibuprofen 400 from Example Distributors with a photo of its bill (`SEEDED_DELIVERY` in `seed-data.ts`), and a prescription photo of Asha Example written today.
- With `E2E_STAFF_BILLING=off` the seed turns "only the owner bills" on, after making the bills.

## Releases

For maintainers of the template. A version is a tag on `main`; the number in `package.json` is not used.

- When a batch of pull requests is on `main` and the public demo works: `gh release create vX.Y.Z --target main --generate-notes`.
- The notes are the pull request titles, so a title is one plain sentence about what changed for the clinic.
- A new feature raises the middle number, a fix the last.
- `npm run build && npx tsx scripts/readme-pictures.ts` retakes the pictures of the README and of `docs/what-each-desk-gets.md` when a screen in them has changed. With `--page` it retakes those of the front page.
