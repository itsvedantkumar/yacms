# Building on it

## How to add to it

Keep the same order inside each change, so that rules are tested before a screen uses them:

1. Write the rule down, and the check that will prove it.
2. Schema: change `src/db/schema.ts`, then `npm run db:generate -- --name <what>`. Only add tables or nullable columns: migrations run before the new code is live. Never edit a migration already on `main`.
3. Pure rules (money, dates) in `src/domain`, with a unit test.
4. Database writes in `src/services`, checking permission first, with a service test.
5. New permission, if needed, in `src/auth/permissions.ts`.
6. Screen: `page.tsx` with `requirePermission`, actions with `authedAction`, the route in `src/app/(app)/nav.ts`, and the screen in `tests/e2e/screens.ts`.
7. End-to-end test in `tests/e2e`, then `npm run check` and `npm run build && npm run test:e2e`.
8. Update [screens](screens.md) and [data model](data-model.md).

A worked example, a new field on a patient, is in [AGENTS.md](../AGENTS.md).

## What to do next

A suggested order, not a commitment:

1. Get the [assumptions](assumptions.md) confirmed and fix whatever differs.
2. Finish [going live](going-live.md), including backups with a tested restore.
3. Then choose new features from what staff ask for. Not built today: sending messages automatically, thermal-printer layouts, barcode scanning, lab result entry, typed doctor notes and prescriptions (a photo of a prescription can be kept), insurance, ABHA, offline use, self-service password reset, two-step sign-in, automatic daily room charges, import of old records.
