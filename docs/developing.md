# Developing

How to run, test, deploy and change the app. The rules of the code are in [AGENTS.md](../AGENTS.md), and the order to work in is in [how to add to it](build-order.md).

It is made with Next.js, React, TypeScript, Tailwind CSS, Drizzle and Postgres (Neon on Vercel, PGlite on your computer), and tested with Vitest and Playwright.

## Run it on your computer

You need Node 24.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. A new database opens the setup page, which needs a setup code: copy `.env.example` to `.env.local` and fill in `SETUP_CODE`. Only Next.js reads that file, not the scripts.

Without `DATABASE_URL` the app keeps its data in `.data/pglite` (PGlite, Postgres inside the app, no server to install). Only one process should open that folder, so stop `npm run dev` before you run a script.

## Work with a coding agent

[AGENTS.md](../AGENTS.md) tells Claude Code, Codex, Cursor and others how this project works, so you can ask in plain words:

> Set up a clinic for me on this computer. It is called Sunrise Clinic.

> Add a field to the patient form: blood group.

We tried both on 28 December 2026, without helping. Claude Code and Codex each set up the clinic and added the field with its tests. Still, check what an agent hands you with `npm run check`.

## Test it

```sh
npm run check                 # types, lint, formatting, unit and service tests
npx playwright install chromium webkit
npm run build && npm run test:e2e
```

The browser tests start four servers: a seeded clinic (`chromium` and `webkit` projects), a clinic nobody has set up (`setup`), a public demo (`demo`) and a clinic where only the owner bills (`locked` and `locked-phone`). The last three always use throwaway databases of their own. So does the first when `DATABASE_URL` is unset.

To run the tests on a real Postgres (the only way to check what happens when two people save at once), set `TEST_DATABASE_URL` and run `npm test`. `.github/workflows/ci.yml` runs all of this on every pull request wherever GitHub Actions is on. In the template's own repository it is switched off for now, so pull requests there are checked by hand and by the release build.

## Deploying

Vercel runs `npm run vercel-build` (see `vercel.json`): checks, database migrations, demo data (only when the demo settings are on), then the build. If a step fails, that build is not released. A release leaves the checks out only when its files are exactly those of a pull request whose own build on Vercel passed them; it asks GitHub, and in any doubt it runs them. A private copy always runs them, because GitHub does not show it without a login.

A database on another computer is always reached encrypted, with its certificate checked; add `sslmode=disable` to its address only on a private network.

**Not on Vercel?** Set `APP_URL`, and put the app behind a proxy that overwrites the `X-Real-IP` header with the visitor's address. Do not expose it directly: the limit on wrong passwords relies on that header.

## Environment variables

| Variable                                                                                  | Required?                    | What it is for                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                                                            | In production                | The Postgres database. A production build on Vercel fails without it                                                                                                                                   |
| `DATABASE_URL_UNPOOLED`                                                                   | No                           | Direct connection for migrations, if your provider has one                                                                                                                                             |
| `SETUP_CODE`                                                                              | Until the first owner exists | At least 8 characters and not easy to guess. The setup page asks for it                                                                                                                                |
| `APP_URL`                                                                                 | Not on Vercel                | For your own domain. Used in receipt links and in the code that opens a patient on a phone. An address on the internet must have https: nobody can sign in there without it                            |
| `HEALTH_KEY`                                                                              | No                           | Lets `/api/health` also check the database                                                                                                                                                             |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`                                                      | No                           | Keeps pages left open during an update working. On Vercel the build derives it from the database address                                                                                               |
| `DEMO_BANNER`                                                                             | Demo only                    | `1` shows the demo warning and allows demo data                                                                                                                                                        |
| `DEMO_PUBLIC`                                                                             | No                           | `1` is for a public showcase only: one-click sign-in, a front page, and every build erases the data. Never for a real clinic                                                                           |
| `DEMO_PW_OWNER`, `DEMO_PW_FRONTDESK`, `DEMO_PW_PHARMACY`, `DEMO_PW_LAB`, `DEMO_PW_DOCTOR` | Demo only                    | Passwords of the demo logins, at least 10 characters                                                                                                                                                   |
| `PGLITE_DIR`                                                                              | No                           | Folder of the built-in database when `DATABASE_URL` is unset                                                                                                                                           |
| `PHOTO_STORAGE_MB`                                                                        | No                           | Megabytes all kept photos may take, a whole number. 400 when unset or unreadable; `0` keeps none                                                                                                       |
| `REQUESTS_GITHUB_REPO`                                                                    | No                           | A private GitHub repository, as `owner/name`, where [requests for the app](assistant-link.md#requests-for-the-app) from assistant links become issues. Needs the token too; ignored in the public demo |
| `REQUESTS_GITHUB_TOKEN`                                                                   | No                           | A fine-grained GitHub token for that one repository, with Issues read and write                                                                                                                        |
| `NEW_USER_PASSWORD`                                                                       | For `npm run user:create`    | Password of the login that command makes                                                                                                                                                               |
| `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`                               | Set by Vercel                | Tell the app its address and whether this is production or a preview                                                                                                                                   |
| `NODE_ENV`                                                                                | Set by Next.js               | Development or production behaviour                                                                                                                                                                    |
| `TEST_DATABASE_URL`                                                                       | No                           | Runs `npm test` on a real Postgres                                                                                                                                                                     |
| `LIVE_BASE_URL`                                                                           | No                           | Runs the browser tests against a deployed site. Use `npx playwright test live-smoke`, or `npm run live-product` for every job of every role; both make records, so never on a clinic in use            |
| `LIVE_PRIVATE`                                                                            | No                           | `1` keeps no picture, trace or screen text of those tests: always on a copy of real data                                                                                                               |
| `LIVE_LOCK_OK`                                                                            | No                           | `1` lets `live-locked` leave all billing to the owner for a few seconds                                                                                                                                |
| `E2E_USER_<ROLE>`, `E2E_PW_<ROLE>`                                                        | With `LIVE_BASE_URL`         | Logins for those tests                                                                                                                                                                                 |
| `E2E_PORT`                                                                                | No                           | First of the four ports of the browser tests, 3210 when unset                                                                                                                                          |
| `E2E_STAFF_BILLING`                                                                       | Set by the browser tests     | `off` seeds a clinic where only the owner bills                                                                                                                                                        |
| `SHOTS`                                                                                   | No                           | `1` takes pictures of every screen                                                                                                                                                                     |
| `CI`                                                                                      | Set by CI                    | Changes how Playwright reports, and refuses `test.only`                                                                                                                                                |

The demo logins are `owner`, `frontdesk`, `pharmacy`, `lab` and `doctor`. Demo data needs `DEMO_BANNER=1` and all five passwords, and fills only a database with no patients or staff, except in a public demo.

## Make it your own

Clinic names, patient ID letters and price lists are set in the browser. `clinic.config.ts` holds the colours, and the first values of the names and ID letters. Keep your copy private if you put your clinic's details in it.

`/style-guide` shows the colours, parts and kinds of page, without a login.

## Get later improvements

Your copy does not follow this repository by itself. Once, to connect a copy that Vercel or "Use this template" made:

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

To take a named version, not the newest state: `git fetch upstream --tags`, then `git merge <version>`, with a version from the [releases](https://github.com/itsvedantkumar/yacms/releases).
