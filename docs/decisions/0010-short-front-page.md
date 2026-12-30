# 0010. A short front page

Date: 2026-12-30. Status: accepted. Replaces the part of [0008](0008-open-source-page-and-agent-guide.md) about the README.

## Context

The README had grown to about 1,200 words, eight pictures and two badges. A visitor gives a repository a few seconds, and had to scroll to learn what the app does and how to start it.

## Decision

- **The first screen:** the name, one sentence, the link to the demo and one screenshot of the main job, booking a visit. No badges, no logo, no centred HTML, no signature.
- **At most 350 words outside code.** The rest is one link away: [what each desk gets](../what-each-desk-gets.md), [put it online](../put-it-online.md), [how it is checked](../how-it-is-checked.md), and working with a coding agent in [developing](../developing.md).
- **Commands that start from nothing:** from `git clone` to the running app in one block, run on a fresh copy before it was written down.
- **On GitHub:** the description is the README's first sentence, there are 12 topics, and `docs/images/social-preview.png` is the picture a shared link shows.

## Rejected

- **The long page, trimmed:** still several screens before the first command.
- **A picture for every desk on the page:** the commands came only after five pictures.
- **`SECURITY.md`, `CONTRIBUTING.md` and `CODE_OF_CONDUCT.md` in `.github`:** the demo's front page links `SECURITY.md` where it is.

## Consequences

- A new feature gets a sentence in the README only when it changes what the app is. Its guide goes into `docs`.
- The deploy link stays in the README: `scripts/check-docs.ts` compares it with `DEPLOY_URL`.
- `scripts/readme-pictures.ts` takes the pictures as before; all but one now stand in `docs`.
