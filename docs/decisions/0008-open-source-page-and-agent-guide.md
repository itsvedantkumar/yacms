# 0008. The page on GitHub and the guide for coding agents

Date: 2026-12-28. Status: accepted.

## Context

Two kinds of visitor open the repository: someone who wants a clinic app, and someone who wants to change one, often with a coding agent. The page said everything to both at once. The guide for agents lay in a folder that most of them do not read.

## Decision

- **One guide, at the root.** `AGENTS.md` is the file that Claude Code, Codex, Cursor and Copilot look for. `CLAUDE.md` holds one line that brings it in, for sessions that read only that file. The guide starts with the two jobs people ask for: set up a clinic, and add a field.
- **Three doors at the top of the README:** try the demo, put it online, build on it. The settings and commands for developers are in [developing](../developing.md).
- **Pictures come from a script.** `scripts/readme-pictures.ts` starts a demo with made-up patients and takes all of them, so they can be made again when a screen changes.
- **The Markdown check stands alone.** `scripts/check-docs.ts` finds broken links, headings and commands. It is not part of `npm run check`: that command guards the release of every clinic's copy, and a clinic may rewrite or delete these pages.
- **Versions are tags.** The notes of a release come from the titles of its pull requests.
- **The `ci` workflow is switched off in the template's own repository** while GitHub cannot run it there. The file stays, so it works in every copy.

## Rejected

- **A skills folder and rule files for each tool:** every tool reads `AGENTS.md`, and a second copy of the rules drifts.
- **A clip at the top of the page:** it goes stale, and the demo is one click away.
- **A `CHANGELOG.md`:** the release pages are the history.

## Consequences

- A change to a command, a convention or the way a field is added goes into `AGENTS.md` in the same pull request.
- A changed screen that stands in the README needs its picture taken again.
- A new environment variable goes into the table in [developing](../developing.md).
- Until `ci` runs again, whoever merges runs the browser tests by hand.
