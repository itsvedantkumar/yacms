# 0001. Stack and design

Date: 2026-12-23. Status: accepted.

## Decision

- **One Next.js 16 app** (React 19, TypeScript 5.9, npm) on Vercel, functions in `sin1` next to the database.
- **Postgres is the only source of truth.** Neon's free plan holds the demo. Drizzle with the plain `pg` driver talks to it, so moving to another Postgres host means changing a URL.
- **PGlite**, Postgres running inside the Node process, serves local development and tests. No Docker is needed and the Vercel build can run the whole suite. It has one connection, so CI runs the suite again on a real Postgres to prove the concurrency rules.
- **Login is hand-written**: users and sessions tables, scrypt hashes, an HttpOnly cookie.
- **Money is integer paise.** The server reads prices from the database and works out every total.
- **The Vercel build is the deploy gate**: typecheck, lint, format check, tests, then migrations, then `next build`. A release of files that already passed skips the checks ([0015](0015-same-files-checked-once.md)). Migrations run before the new code is live, so schema changes only add.

## Rejected

- **Forking an open-source hospital system** (OpenMRS, OpenEMR, GNU Health, Marley, Care): none runs on Vercel, and several are GPL or AGPL.
- **SQLite or Turso**: weaker concurrency for bill numbers and stock.
- **better-auth**: built around email and public sign-up, both of which we would have to lock down.

## Consequences

- There is no offline mode. When Postgres or Vercel is down, staff cannot use the app.
- Each write is one transaction, so a failure saves nothing. The app does not retry by itself.
- Vercel Hobby is for non-commercial use and Neon has no India region. Real clinic use needs a paid plan and a database in India with backups.
