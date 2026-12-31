# 0012. Cards, a search that finds, and one way to collect

Date: 2026-12-30. Status: accepted. Replaces the look and the frame of [0004](0004-workbench-design-system.md); its tokens, lint rule and checks against drift stay.

## Context

The screens were correct but plain: white on white, the same weight everywhere, and the front desk needed three screens to see who is next, who has not paid, and to take the fee. The owner chose this look from three drawn screens (the front desk's Home, the owner's Home, a patient).

## Decision

- **Cards on a tinted ground.** Everything stands in white cards 20 px apart. Colours still come from the `@theme` block, and every blue is mixed from the two accents of the clinic.
- **The frame.** A white menu in groups (Clinic, Departments, Money, Setup) with the number of pending payments, and a bar with the patient search and who is signed in. Below 1024 px the menu is behind a button and the search has a row of its own.
- **The title is in the page**, with the buttons of that screen beside it, at the same place everywhere. A page about a person has that head as a card.
- **The search finds while typing** on every screen, shows what a patient owes to whoever may see it, and offers to register the name when nobody fits.
- **Home answers the day's question** of each desk. For the front desk that is today's tokens with their fees, by doctor. The owner's has "Register" and "New visit" too, because in a small clinic the front desk often works with that login.
- **Collect** is the one word and the one window for taking a fee or a balance, from a row, a pane or a page. It asks for the mode only; discount, part payment, change and reference number open in the same window. A message afterwards says what was taken and prints the bill.

## How each part fails

- **Search without an answer:** "Search failed. Check the internet." What was typed stays.
- **Collect without an answer:** the window stays open with the usual message and everything typed. The same request again records the money once (`requestId`; one bill for each visit).
- **The number in the menu:** read with the user for each page. Without a database the page fails as before; it never says 0 for "not known".
- **Home:** one failed figure shows the error page with "Try again", never a made-up zero. It reads again when someone comes back to the tab after a minute, and keeps the old list when that fails.

## Rejected

- **The title inside the header row:** the search and the person need the room, and long names were cut.
- **"Register" and "New visit" on every screen:** the search registers, Alt+N starts a visit, and the buttons stand where that work begins.
- **A fee form in the pane as well as the window:** two ways to do one thing.
- **A timer that reloads Home:** it would keep a free database awake day and night.
- **Showing who is in with the doctor:** the app does not record it.

## Consequences

- The papers keep the old sizes and colours, set back for `[data-paper]` in `globals.css`. A changed token needs its old value there. The front page did too, until [0013](0013-front-page.md).
- A new list of people starts with `PersonCell`; a new screen that takes money uses `CollectButton`.
- Only screens with work to start have a blue button; the others have none.
