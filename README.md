# YACMS: Yet Another Clinic Management System

A clinic management web app for a small Indian clinic. Made to be simple enough for staff who do not like computers: one search box, large buttons, one screen per job, on a phone, tablet or computer.

![New OPD visit on a computer](docs/images/opd-visit.png)

<img src="docs/images/owner-phone.png" alt="The owner's home screen on a phone" width="260">

- **Front desk:** patients with their own ID, doctors' OPD sittings with tokens, admissions (IPD), receipts to print or send on WhatsApp, pending payments, one statement per patient.
- **Pharmacy:** stock by batch and expiry, sales by strip or tablet, low-stock and expiry alerts, Schedule H1 register.
- **Lab:** bills, and which samples and reports are waiting.
- **Owner:** day-end collection with a cash count, each doctor's share, price lists, staff logins, and a log of every cancellation and refund.

It leaves out doctor notes and prescriptions, typed lab results, insurance, ABHA and offline use.

> Before real use, confirm [the assumptions](docs/assumptions.md) with your accountant and pharmacist, and follow [going live](docs/going-live.md). Nothing here is legal or tax advice, and the software comes without any warranty.

## Make it your clinic's

1. Press **Use this template** on GitHub, then **Create a new repository**. Keep yours private.
2. Edit `clinic.config.ts`: name, pharmacy name, patient ID letters, colours. It is the only file you need to change.
3. On [Vercel](https://vercel.com/new), import your repository. The first build stops with "DATABASE_URL is not set"; that is expected.
4. In the Vercel project, open **Storage** and connect a Postgres database, such as Neon. Leave Neon's "Auth" and "Data API" off.
5. In the project's environment variables set `APP_URL` to your address, for example `https://your-clinic.vercel.app`. To try it with made-up patients, also set `DEMO_BANNER` to `1` and choose the four `DEMO_PW_...` passwords (at least 10 characters).
6. Deploy again. The build makes the tables and, if you asked for it, the demo data. Sign in as `owner`.

`vercel.json` runs the app in Singapore (`sin1`). Put the database in the same region, or change it there.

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

## Run it on your computer

You need Node 24.

```sh
npm ci
NEW_USER_PASSWORD='choose-10-or-more' npm run user:create -- --username owner --name "Owner" --role owner
npm run dev
```

Open http://localhost:3000. You are asked to change the password at first sign-in.

Without `DATABASE_URL` the app keeps its data in `.data/pglite` (PGlite, Postgres inside the app, no server to install). Run `npm run user:create` while `npm run dev` is stopped, because only one process should open that folder.

## Test it

```sh
npm run check                 # types, lint, formatting, unit and service tests
npx playwright install chromium webkit
npm run build && npm run test:e2e
```

Leave `DATABASE_URL` unset, and the end-to-end run uses its own throwaway database.

To run the tests on a real Postgres (the only way to check what happens when two people save at once), set `TEST_DATABASE_URL` and run `npm test`. CI (`.github/workflows/ci.yml`) does this on every pull request.

## Deploy it

Vercel runs `npm run vercel-build` (see `vercel.json`): checks, then database migrations, then demo data (only when the demo settings are on), then the build. If a step fails, that build is not released.

| Environment variable                                                    | What it does                                                                        |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                          | The Postgres database. A production build fails without it                          |
| `DATABASE_URL_UNPOOLED`                                                 | Direct connection used for migrations, if your database provider has one            |
| `APP_URL`                                                               | Public address, used in receipt links                                               |
| `HEALTH_KEY`                                                            | Lets `/api/health` also check the database                                          |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`                                    | Keeps pages that are open during an update working: `openssl rand -base64 32`, once |
| `DEMO_BANNER`                                                           | `1` shows the demo warning and allows demo data                                     |
| `DEMO_PW_OWNER`, `DEMO_PW_FRONTDESK`, `DEMO_PW_PHARMACY`, `DEMO_PW_LAB` | Passwords of the demo logins                                                        |

`APP_URL` must start with `https://`, or the sign-in cookie loses its protection. A database on another computer is always reached encrypted, with its certificate checked; add `sslmode=disable` to its address only on a private network.

**Not on Vercel?** Put the app behind a proxy that overwrites the `X-Real-IP` header with the visitor's address, and do not expose it directly: the limit on wrong passwords relies on that header.

The demo logins are `owner`, `frontdesk`, `pharmacy` and `lab`. Demo data is created only when `DEMO_BANNER` is `1`, all four passwords are set and the database has no patients or staff.

## Documents

- [Going live](docs/going-live.md)
- [Assumptions to confirm](docs/assumptions.md)
- [Screens and who may open them](docs/screens.md)
- [Data model, money and numbering rules](docs/data-model.md)
- [How to add to it](docs/build-order.md)
- [The rules it keeps](docs/spec.md) and [decisions](docs/decisions)

## Licence

[MIT](LICENSE). To report a security problem, see [SECURITY.md](SECURITY.md).
