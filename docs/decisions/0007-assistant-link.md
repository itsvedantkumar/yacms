# 0007. A private link for a staff member's AI assistant

Date: 2026-12-27. Status: accepted.

## Context

Typing a supplier's bill, a price list or a doctor's timings into the app is slow. Many people already have an AI assistant that can read a photo. The clinic runs on the free tiers of Vercel and Neon, Postgres is its only store, and its owner is not an engineer.

## Decision

- **A private link for one person.** The owner makes it in Settings. It acts as that person, with their rights at that moment, in four areas only. The clinic pays for no AI.
- **An MCP server in the app.** A stateless HTTP endpoint, with the token in the address or in a header. Only the hash of the token is stored.
- **Save in two calls.** `prepare` tries the changes by the services' own rules, rolls them back and keeps a draft. `save` saves that draft, all of it or nothing. The assistant shows the summary and asks in the chat.
- **Limits in Postgres.** Counts of requests, drafts, patients checked and changes saved are columns and rows of the same database.
- **The list layout.** The owner chose it from three drawn in [docs/design/assistants](../design/assistants).

## Rejected

- **A bot of the clinic's own:** the clinic would pay for and run an AI.
- **Tick boxes per link:** one more choice, and the person's own rights already bound it. Replaced by [0013](0013-answers-and-visits.md): one switch for links that also read.
- **Approval inside the app instead of in the chat:** someone would have to open the app for every photo.
- **A confirmation code computed from the changes instead of a stored draft:** assistants do not resend long input unchanged.
- **Limits in Redis:** a second store for a handful of counters.
- **An MCP library:** the protocol is about 200 lines and adds no dependency.

## Consequences

- The app cannot see the "yes" in the chat. The limits and the log bound what an assistant does without one.
- A token in the address is in the hosting's request log. No log drain or viewer may be added while such links are in use.
- A new tool needs a check of its area and a row in the abuse list of the [rules](../spec.md).
- `prepare` must never call `createPatient`: a rollback does not give the patient number back.
- A client may keep the tool list for an hour, so tools and arguments only gain optional parts.
- A lost link cannot be shown again. The owner turns it off and makes a new one.

See [assistant links](../assistant-link.md).
