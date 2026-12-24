# 0005. Setup in the browser and a public demo

Date: 2026-12-24. Status: accepted.

## Context

A clinic owner without technical knowledge should put the app online with one button, with no terminal and no edit of code. People should be able to try it without signing up.

## Decision

- **Setup in the browser.** Until there is a login, `/setup` names the clinic and makes the first owner. It asks for `SETUP_CODE`, typed into the deploy form. A fresh address can be found by strangers in certificate logs, so the address alone must not be enough. A code shorter than 8 characters does not count, nor does one that is easy to guess, such as `12345678`.
- **The owner's browser is known from setup on.** Setup counts as a sign-in there, so a stranger who guesses passwords for `owner` cannot keep the owner out.
- **Wrong codes count for the whole site.** After five in 15 minutes everyone waits. A stranger can change addresses.
- **A public demo only with `DEMO_PUBLIC=1`.** It has one-click sign-in without a password, and the clinic details and the logins cannot be changed. It also needs `DEMO_BANNER=1` and the four `DEMO_PW_` passwords, or the build fails. The sign-in itself checks that `DEMO_BANNER=1` is set and that every login is one of the four made-up people: `DEMO_PUBLIC` set by mistake, or an old deployment that still has it, must not open a real clinic.
- **Every build wipes the demo.** It refuses, and erases nothing, when any login is not one of the four made-up people, by username and name. The new data replaces the old in one transaction.
- **Front page only there.** A visitor who is not signed in sees it at `/`. A clinic's own site asks for sign-in.
- **A stable server-action key.** `scripts/build.ts` derives `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` from the database address, unless it is set, so that a page left open across an update keeps working.

## Rejected

- **A link by e-mail:** it needs an e-mail service and its keys before the app can be used.
- **The first visitor becomes the owner:** a stranger could get there first.
- **A reset route for the demo:** an address that erases data could be called on the wrong site. Only a build does it.
- **A server-action key that the owner makes and pastes in:** one more technical step before the app works well.

## Consequences

- The owner has to keep the code until setup is done.
- Anyone can make five wrong guesses and keep the owner waiting for 15 minutes, again and again, until setup is done.
- A new database address changes the server-action key, so pages open at that moment must be reloaded.
- A new way to change the clinic details or a login must call `assertNotPublicDemo` first.
- Everything else can be changed in the demo, so a visitor may meet what another one typed until the next build.
