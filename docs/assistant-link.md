# Assistant links

A link lets one member of staff's AI assistant add to the clinic app from a photo or a message. The assistant reads the photo, shows what it read and saves after you say yes. The app runs no AI.

The owner makes each link in **Settings → Assistants** (`/settings/assistants`). A link acts as one person. It can add only what that person may add in the app, and the audit log shows their name and the link's name.

| Area                      | Who has it                       |
| ------------------------- | -------------------------------- |
| Medicines and stock       | owner, pharmacy                  |
| Doctors and their timings | owner                            |
| Price lists               | owner                            |
| New patients              | owner, front desk, pharmacy, lab |

A link never touches bills, payments, reports, staff or settings. It does not read patient records, stock counts or a doctor's share. It removes no doctor, medicine or price and never lowers stock. It can change and remove a doctor's sittings.

## Connect a chat assistant

1. In **Settings → Assistants**, press **Add a link**, choose the person and name the assistant.
2. Copy the message. It is shown only this once.
3. Send it to the assistant. It is an MCP server (streamable HTTP, no login). An assistant that cannot add MCP servers can open the link, which explains how to use it over plain HTTP.
4. Send a photo, such as a supplier's bill or a price list.
5. Read what it shows. Answer **yes** to save, or correct it.

## Connect a client that sends headers

Use `<app>/api/assistant` as the address, with the header `Authorization: Bearer <token>`. The token is the last part of the link. This keeps the token out of the hosting's request log.

**While any link in the address form is in use, never add a log drain or a viewer to the hosting project.** The request log holds the address, and the address holds the token.

## The tools

A link has the reading tools of its areas, plus `prepare` and `save`.

- `find_medicines`: medicines by part of the name, with their newest batches, without counts.
- `list_doctors`: doctors with fees and weekly sittings, without the share.
- `list_prices`: one price list, OPD, IPD or lab.
- `prepare`: checks changes and answers with a summary and a draft id. It saves nothing in the clinic's records.
- `save`: saves a draft, all of it or nothing.

## Limits

| What                                          | Limit                                                |
| --------------------------------------------- | ---------------------------------------------------- |
| Working links                                 | 20                                                   |
| Name of a link                                | 40 characters                                        |
| A link without use                            | stops for good after 30 days                         |
| Turned off or expired links in the list       | shown for 30 days                                    |
| Requests of one link                          | 120 in 10 minutes                                    |
| Size of a request                             | 150,000 bytes                                        |
| Changes in one draft                          | 100                                                  |
| New patients in one draft                     | 10                                                   |
| Drafts                                        | 60 in an hour                                        |
| New patients checked                          | 100 in 24 hours                                      |
| Changes saved                                 | 500 in 24 hours                                      |
| A draft can be saved                          | for 30 minutes, once                                 |
| A draft's row                                 | deleted at the link's first `prepare` after 24 hours |
| Medicines from `find_medicines`               | 20, each with its 10 newest batches                  |
| Text searched by `find_medicines`             | 2 to 60 characters                                   |
| Look-alikes told for one new patient          | 5                                                    |
| Sittings added, changed or removed per doctor | 14 of each in one change                             |
| A price on a list                             | ₹0.01 to ₹10,00,000                                  |

Saving a draft again gives the first result. A new patient who looks like one already registered is saved only after you say to add them all the same. The assistant is told the patient number and nothing else about that patient.

## If a link gets lost

Whoever has the link can, within that person's rights:

- add stock, add and change medicines, doctors and prices, remove a doctor's sittings and register new patients;
- read the medicine names and batches, the doctors and the price lists;
- learn the patient number of someone who looks like a patient they send.

They cannot read patient records, bills or payments, see stock counts or a doctor's share, remove a doctor, medicine or price, lower stock, or reach staff and settings.

What to do:

1. Turn the link off in **Settings → Assistants**. It stops at the next request and cannot be turned on again. Removing the person's access also stops it, but only until they have access again.
2. Look in **Reports → Audit log** for entries marked "through the assistant link", and correct what is wrong.
3. Make a new link.

## Abuses and their tests

The test files are `tests/services/assistant-mcp.test.ts`, `tests/services/assistant-links.test.ts`, `tests/services/auth-proxy.test.ts`, `tests/e2e/assistants.spec.ts` and `tests/e2e/demo-public.spec.ts`. The defences are in [the rules](spec.md), section 6.

| Abuse                                              | Tests                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guessing a link                                    | `every bad token gets the same 404, and a malformed one asks no database`; `the database holds the hash of the token and nowhere the token`                                                                                                                                                                                                       |
| A leaked link                                      | `no answer, summary or refusal has a stock count or a share`; `turning a link off stops the very next request; too many get 429`; `after 31 days without use a link has expired, and stays so`; `the audit log names the link behind an entry, and says what was done`                                                                            |
| Doing more than the person may                     | `a tool or a change outside the areas is refused, also after a change of role`; `a new role counts from the next request on; a temporary password stops nothing`; `the link of a person who lost access opens nothing`                                                                                                                            |
| Finding out who is a patient                       | `a look-alike is added only when asked for, and only the number is told`; `a refused prepare names no look-alike`; `ten patients fit in one prepare, and nobody twice`; `a link checks 100 new patients in 24 hours, saved or not`                                                                                                                |
| A photo or document telling the assistant to save  | `the instructions ask for a yes before save, and name the limits`; `a new medicine with a batch is saved as shown, and only by save`; `no text can break the summary or the database`                                                                                                                                                             |
| Flooding, large bodies, filling the database       | `a web page, a wrong type and a large body are refused in this order`; `request 121 in ten minutes is refused, and after them the count starts again`; `a link prepares 60 drafts an hour`; `a link saves 500 changes in 24 hours; what is not saved does not count`; `the next draft empties expired ones and deletes those older than 24 hours` |
| Saving twice, another link's draft, a stale draft  | `saving twice adds the stock once and gives the first result again`; `two saves of one draft at the same time make one delivery`; `an unknown draft and another link's are the same: no such draft`; `after 30 minutes a draft cannot be saved`                                                                                                   |
| A web page calling it                              | `a web page, a wrong type and a large body are refused in this order`                                                                                                                                                                                                                                                                             |
| Secrets or patient details in logs                 | `a failing database gives 500 and says nothing about itself, here or in the log`; `no refusal contains the token`; `a saved draft keeps numbers and no names`                                                                                                                                                                                     |
| Staff making or reading links                      | `nobody but the owner opens the assistant links`; `only the owner makes, lists and turns off links`; `the message with the link is shown once, and not lost by a slip`                                                                                                                                                                            |
| Handing out a working link in the public demo      | `no assistant link is made, and the address for them answers nobody`; `in the public demo there is nothing here`; `no link can be made in the public demo`                                                                                                                                                                                        |
| Injection through a text field                     | `no text can break the summary or the database`                                                                                                                                                                                                                                                                                                   |
| Hammering the public address to use database hours | `a malformed token is refused without asking the database`; `%s is public`; `%s is not public`                                                                                                                                                                                                                                                    |

## The risk that remains

The app cannot see the chat. It cannot tell whether you said yes. It makes saving take two calls, writes the summary itself and tells the assistant that only you can say yes. An assistant that ignores this, or is fooled by a photo or document, can save without asking. The limits above bound the damage, and the audit log names the link. Turn off a link you do not trust.

## MCP

The server speaks streamable HTTP and versions `2026-07-28` (no handshake), `2025-11-25`, `2025-06-18` and `2025-03-26`. A request that names no version is taken as `2025-03-26`.

One leniency: a POST need not list both `application/json` and `text/event-stream` in `Accept`. The answer is always JSON. A GET returns the instructions as text; there is no event stream.
