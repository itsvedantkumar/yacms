# 0004. Workbench design system

Date: 2026-12-24. Status: the look and the frame are replaced by [0012](0012-cards-and-collect.md); the tokens and the checks against drift stay. Replaces [0002](0002-layout.md).

## Context

Menus and headers differed from page to page, and each screen typed its own sizes and colours. A new screen had nothing to copy that was sure to match.

## Decision

- **Tokens.** The `@theme` block of `src/app/globals.css` is the whole scale of colours, text sizes, corners, shadows and spacing. Named layouts are `@utility` rules in the same file.
- **One shell.** `src/app/(app)/layout.tsx` draws the menu at the left (a button below 1024 px) and one header, the same on every screen: patient search, "Register" and the main button of the role.
- **The title is inside the header row.** `Page` takes the columns and rows of the shell by CSS subgrid (`shell`, `shell-page`), so each page owns its title and it still stands in that row. A phone has no room for it there: the row has the clinic's name, and the title a row of its own below.
- **One blue button.** The main button of the header is white where `<main>` has a primary button of its own. A CSS rule does it, so no screen can forget it.
- **Shared parts.** Every signed-in screen is one `Page`. `Split` puts a pane beside the content. Without room, a `sheet` pane replaces the list and a `stack` pane goes below.
- **Style guide.** `/style-guide` shows the tokens, parts and kinds of page. It needs no login.
- **Checks against drift.** The lint rule `style/no-drift` rejects sizes and colours outside the tokens. Browser tests check the sizes on every screen (`tokens.spec.ts`) and that the frame does not move (`shell.spec.ts`). A unit test fails when a page has no screen in `tests/e2e/screens.ts`.

## Rejected

- **The title outside the header:** it takes a second row on every screen.
- **A header per page:** headers drift apart, and the buttons move.
- **Job tiles on Home:** the jobs are in the menu and the header. Home shows the day's numbers and lists.
- **A component library:** the app needs few parts, and a library brings its own look and a second scale.

## Consequences

- A page renders only a `Page`. Anything beside it lands in the grid of the shell.
- A new size or colour needs a named token or `@utility` first.
- A screen's own buttons go in `Page actions`, not in the header.
- A change to `Page`, `Split` or the shell utilities affects every screen, so run the browser tests in both browsers.
