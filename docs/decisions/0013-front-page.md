# 0013. A front page that shows each desk

Date: 2026-12-31. Status: accepted. Replaces what [0012](0012-cards-and-collect.md) says about the public front page.

## Context

The app got a new look, but the front page of the public demo kept the old sizes and colours and listed 22 features. The owner wants a clinic owner to understand the app at a glance. He chose the direction from pages of other products: a plain headline in the middle on pale blue, the app on a computer with a phone in front, small buttons that change the picture, and cards with a small picture each.

## Decision

- **The same look as the app:** its blue, cards, type and corners. Only the front page uses `hero`, `lead`, the `large` button and `front-sky`; they are tokens like the others and stand in the style guide.
- **Five desk buttons change one picture.** Each shows the real screen of that desk on a computer and on a phone, and one sentence. The owner is first. They are the radio buttons of `SegmentChoice`, so the arrow keys work, and without scripts the owner's screens still show.
- **Little text.** Four cards, three steps to put it online, and what to know before real use. The full list of each desk is in [what each desk gets](../what-each-desk-gets.md).
- **The limits stay on the page:** what the app leaves out, that a working clinic needs paid plans, and that the app makes no backups.
- **Nothing invented:** no customers, numbers or quotes. The pictures are of the demo, whose patients are made up, and the page says so.

## Rejected

- **One picture for all desks:** it shows the work of one person, and the app is for five.
- **A strong glow behind the picture:** it draws the eye away from the screens.
- **Photos of people:** they would be strangers who do not use the app.

## Consequences

- `offScale` in `tests/e2e/checks.ts` measures this page like every other; it has no sizes of its own any more.
- The pictures come from `npx tsx scripts/readme-pictures.ts --page`. Take them again when one of those screens changes.
- A phone never loads the computer pictures: they are lazy and not displayed there.
