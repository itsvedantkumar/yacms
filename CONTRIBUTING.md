# Contributing

Thank you for helping. This page says what fits, and how to send it.

## What is welcome

Anything that more than one small clinic can use: a fault you found, a clearer word on a screen, a job that takes fewer steps. What only one clinic needs belongs in that clinic's own copy.

## Before you start

A small fix can come as a pull request right away. For anything bigger, [open an issue](https://github.com/itsvedantkumar/yacms/issues/new/choose) first, so that nobody builds something that does not fit.

## Run it

You need Node 24.

```sh
npm ci
cp .env.example .env.local   # then type a setup code of 8 or more characters after SETUP_CODE=
npm run dev
```

More is in [developing](docs/developing.md).

## The rules of the code

[AGENTS.md](AGENTS.md) has the commands, the conventions and the parts to build a screen from. It is written for coding agents and is just as true for people. [How to add to it](docs/build-order.md) has the order to work in.

## Before the pull request

- `npm run check` passes.
- For a change someone can see, the browser test of its area passes in both browsers: `npm run build && npx playwright test opd`, with the name of a file in `tests/e2e`. The browsers come with `npx playwright install chromium webkit`.
- For a changed screen, add a picture of it on a phone and on a computer.
- For changed Markdown, `npx tsx scripts/check-docs.ts` passes.

Automatic checks do not run on pull requests here for now, so say which of these you ran.

## The title

One plain sentence about what changes for the clinic, such as "Show the batch number on the pharmacy bill". It becomes the line in the release notes.

## With a coding agent

Welcome. You ran the checks yourself, and you can explain the change.

## Never real patient details

Not in an issue, a picture, a test or a commit. Make up names, and use phone numbers such as 9000000001.

## Licence

Your contribution comes under the [MIT licence](LICENSE), like the project. Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md).
