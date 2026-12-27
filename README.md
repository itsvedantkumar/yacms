# YACMS: Yet Another Clinic Management System

A free clinic management web app for a small Indian clinic, on a phone, tablet or computer. It is made for staff who do not like computers: one search box, large buttons, one screen for each job.

**[Try the demo](https://yacms.vercel.app)** · **[Put it online](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fitsvedantkumar%2Fyacms&project-name=my-clinic&repository-name=my-clinic&env=SETUP_CODE&envDescription=Make+up+a+setup+code+of+at+least+8+characters.+Your+new+site+asks+for+it+once%2C+so+nobody+else+can+claim+it.&envLink=https%3A%2F%2Fyacms.vercel.app%2F%23put-it-online&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D&demo-title=YACMS&demo-description=Patients%2C+OPD+tokens%2C+admissions%2C+bills%2C+pharmacy+stock+and+lab+work+for+a+small+Indian+clinic%2C+on+a+phone%2C+tablet+or+computer.&demo-url=https%3A%2F%2Fyacms.vercel.app&demo-image=https%3A%2F%2Fraw.githubusercontent.com%2Fitsvedantkumar%2Fyacms%2Fmain%2Fdocs%2Fimages%2Fopd-visit.png)**

![New visit on a computer](docs/images/opd-visit.png)

<img src="docs/images/owner-phone.png" alt="The owner's home screen on a phone" width="260">

- **Front desk:** patients with their own ID, doctors' OPD sittings with tokens, admissions (IPD), receipts to print or send on WhatsApp, pending payments, one statement per patient.
- **Pharmacy:** stock by batch and expiry, sales by strip or tablet, low-stock and expiry alerts, Schedule H1 register.
- **Lab:** bills, and which samples and reports are waiting.
- **Owner:** day-end collection with a cash count, each doctor's share, price lists, staff logins, and a log of every cancellation and refund.
- **AI assistant:** the owner can give a staff member a private link, so their assistant adds stock, doctors, prices and new patients from a photo and asks before it saves.

It leaves out doctor notes and prescriptions, typed lab results, insurance, ABHA and offline use.

## Put it online

You do all of it in the web browser. There is nothing to install.

1. **Sign up.** Press **[Put it online](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fitsvedantkumar%2Fyacms&project-name=my-clinic&repository-name=my-clinic&env=SETUP_CODE&envDescription=Make+up+a+setup+code+of+at+least+8+characters.+Your+new+site+asks+for+it+once%2C+so+nobody+else+can+claim+it.&envLink=https%3A%2F%2Fyacms.vercel.app%2F%23put-it-online&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D&demo-title=YACMS&demo-description=Patients%2C+OPD+tokens%2C+admissions%2C+bills%2C+pharmacy+stock+and+lab+work+for+a+small+Indian+clinic%2C+on+a+phone%2C+tablet+or+computer.&demo-url=https%3A%2F%2Fyacms.vercel.app&demo-image=https%3A%2F%2Fraw.githubusercontent.com%2Fitsvedantkumar%2Fyacms%2Fmain%2Fdocs%2Fimages%2Fopd-visit.png)**. Vercel, the company that will run your site, asks you to continue with GitHub; make a free account there if you have none. GitHub keeps your copy of the app.
2. **Name it and make up a code.** Type a name such as `my-clinic`, choose Singapore for the database, and switch off its "Auth", which the app does not use. Then make up a setup code of at least 8 characters and write it down. Press **Deploy** and wait until Vercel says that your site is ready.
3. **Open your site.** Your new address opens on the setup page. Type the code, name your clinic and choose your password. Then you are signed in as the owner.

**The setup page says "Add a setup code first".** The code is missing, shorter than 8 characters or easy to guess, such as `12345678`.

1. On Vercel, open your project and choose **Environment Variables**.
2. Add one with the name `SETUP_CODE`. As its value, make up a code of at least 8 characters that is not easy to guess. Press **Save**.
3. Under **Deployments**, open the menu of the newest one and press **Redeploy**. When it is ready, load the setup page again.

After five wrong codes, everyone has to wait 15 minutes before trying again. Once the clinic is set up, the setup page is closed and you may delete `SETUP_CODE`.

## Before real use

- **Paid plans.** Vercel's free plan is for personal or non-commercial use only. Check your database plan too.
- **Backups.** The app makes none. Set them up and test a restore.
- **Region.** The app and database are meant to be in Singapore. The database's region cannot be changed later.
- **Rules.** Ask your accountant and pharmacist to confirm [what the app assumes](docs/assumptions.md).

Follow [going live](docs/going-live.md). Nothing here is legal or tax advice, and the software comes without any warranty.

## For developers

### Run it on your computer

You need Node 24.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. A new database opens the setup page, which needs a setup code: copy `.env.example` to `.env.local` and fill in `SETUP_CODE`. Only Next.js reads that file, not the scripts.

Without `DATABASE_URL` the app keeps its data in `.data/pglite` (PGlite, Postgres inside the app, no server to install). Only one process should open that folder, so stop `npm run dev` before you run a script.

### Test it

```sh
npm run check                 # types, lint, formatting, unit and service tests
npx playwright install chromium webkit
npm run build && npm run test:e2e
```

The browser tests start three servers: a seeded clinic (`chromium` and `webkit` projects), a clinic nobody has set up (`setup`) and a public demo (`demo`). The last two always use throwaway databases of their own. So does the first when `DATABASE_URL` is unset.

To run the tests on a real Postgres (the only way to check what happens when two people save at once), set `TEST_DATABASE_URL` and run `npm test`. CI (`.github/workflows/ci.yml`) does this on every pull request.

### Deploying

Vercel runs `npm run vercel-build` (see `vercel.json`): checks, database migrations, demo data (only when the demo settings are on), then the build. If a step fails, that build is not released.

A database on another computer is always reached encrypted, with its certificate checked; add `sslmode=disable` to its address only on a private network.

**Not on Vercel?** Set `APP_URL`, and put the app behind a proxy that overwrites the `X-Real-IP` header with the visitor's address. Do not expose it directly: the limit on wrong passwords relies on that header.

### Environment variables

| Variable                                                                | Required?                    | What it is for                                                                                                                     |
| ----------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                          | In production                | The Postgres database. A production build on Vercel fails without it                                                               |
| `DATABASE_URL_UNPOOLED`                                                 | No                           | Direct connection for migrations, if your provider has one                                                                         |
| `SETUP_CODE`                                                            | Until the first owner exists | At least 8 characters and not easy to guess. The setup page asks for it                                                            |
| `APP_URL`                                                               | Not on Vercel                | For your own domain. Used in receipt links. An address on the internet must have https: nobody can sign in there without it        |
| `HEALTH_KEY`                                                            | No                           | Lets `/api/health` also check the database                                                                                         |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`                                    | No                           | Keeps pages left open during an update working. On Vercel the build derives it from the database address                           |
| `DEMO_BANNER`                                                           | Demo only                    | `1` shows the demo warning and allows demo data                                                                                    |
| `DEMO_PUBLIC`                                                           | No                           | `1` is for a public showcase only: one-click sign-in, a front page, and every build erases the data. Never for a real clinic       |
| `DEMO_PW_OWNER`, `DEMO_PW_FRONTDESK`, `DEMO_PW_PHARMACY`, `DEMO_PW_LAB` | Demo only                    | Passwords of the demo logins, at least 10 characters                                                                               |
| `PGLITE_DIR`                                                            | No                           | Folder of the built-in database when `DATABASE_URL` is unset                                                                       |
| `NEW_USER_PASSWORD`                                                     | For `npm run user:create`    | Password of the login that command makes                                                                                           |
| `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`             | Set by Vercel                | Tell the app its address and whether this is production or a preview                                                               |
| `NODE_ENV`                                                              | Set by Next.js               | Development or production behaviour                                                                                                |
| `TEST_DATABASE_URL`                                                     | No                           | Runs `npm test` on a real Postgres                                                                                                 |
| `LIVE_BASE_URL`                                                         | No                           | Runs the browser tests against a deployed site. Use `npx playwright test live-smoke`; it makes a bill, so never on a clinic in use |
| `E2E_USER_<ROLE>`, `E2E_PW_<ROLE>`                                      | With `LIVE_BASE_URL`         | Logins for that smoke test                                                                                                         |
| `SHOTS`                                                                 | No                           | `1` takes pictures of every screen                                                                                                 |
| `CI`                                                                    | Set by CI                    | Changes how Playwright reports, and refuses `test.only`                                                                            |

The demo logins are `owner`, `frontdesk`, `pharmacy` and `lab`. Demo data needs `DEMO_BANNER=1` and all four passwords, and fills only a database with no patients or staff, except in a public demo.

### Make it your own

Clinic names, patient ID letters and price lists are set in the browser. `clinic.config.ts` holds the colours, and the first values of the names and ID letters. Keep your copy private if you put your clinic's details in it.

`/style-guide` shows the colours, parts and kinds of page, without a login.

### Get later improvements

Your copy does not follow this repository by itself. Once, to connect them:

```sh
git remote add upstream https://github.com/itsvedantkumar/yacms.git
git fetch upstream
git merge --allow-unrelated-histories -s ours upstream/main -m "Follow YACMS"
```

The last command changes no files: it only records that your copy already has everything up to now, so run it right after making the copy. From then on:

```sh
git fetch upstream
git merge upstream/main
npm ci && npm run check
```

Bring both in with a merge commit. A squash merge loses the connection.

## Documents

- [Going live](docs/going-live.md)
- [Assumptions to confirm](docs/assumptions.md)
- [Screens and who may open them](docs/screens.md)
- [Assistant links](docs/assistant-link.md)
- [Data model, money and numbering rules](docs/data-model.md)
- [How to add to it](docs/build-order.md)
- [The rules it keeps](docs/spec.md) and [decisions](docs/decisions)

## Licence

[MIT](LICENSE). To report a security problem, see [SECURITY.md](SECURITY.md).
