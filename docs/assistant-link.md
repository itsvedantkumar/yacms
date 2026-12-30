# Assistant links

A link lets one member of staff's AI assistant add to the clinic app from a photo, a voice note, a video or a message. The assistant shows what it understood and saves after you say yes. The app runs no AI, so how well a voice note or a video is understood depends on the assistant.

![A chat: a photo of a supplier's bill is sent, the assistant lists the three medicines it read and asks whether to save, then a voice note changes two prices. Beside it the app on a phone, with the photo of the bill above what was entered](images/assistant.png)

The messages in the picture are from a try with Instinct and made-up data, shortened.

The owner makes each link in **Settings → Assistants** (`/settings/assistants`). A link acts as one person. It can add only what that person may add in the app, and the audit log shows their name and the link's name.

| Area                      | Who has it                       |
| ------------------------- | -------------------------------- |
| Medicines and stock       | owner, pharmacy                  |
| Doctors and their timings | owner                            |
| Price lists               | owner                            |
| New patients              | owner, front desk, pharmacy, lab |
| Prescription photos       | owner, front desk, pharmacy, lab |

A link never touches bills, payments, reports, staff or settings. Of a patient it reads only the name, for a patient number given with a prescription. It does not read stock counts, a doctor's share or a kept photo. It removes no doctor, medicine, price or photo and never lowers stock. It can change and remove a doctor's sittings.

## Connect a chat assistant

1. In **Settings → Assistants**, press **Add a link**, choose the person and name the assistant.
2. Copy the message. It is shown only this once.
3. Send it to the assistant. It is an MCP server (streamable HTTP, no login). An assistant that cannot add MCP servers can open the link, which explains how to use it over plain HTTP.
4. Send a photo, such as a supplier's bill or a price list, a voice note, a video or a message.
5. Read what it shows. Compare batch numbers with the pack. Answer **yes** to save, or correct it.

The assistant is told to say so when it cannot hear a voice note or watch a video. Nothing of either is kept in the app, only the changes.

## Photos the app keeps

Two kinds, and no other file:

| Photo                                   | Where it shows                                                                        | Who may open it                  |
| --------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------- |
| A supplier's bill, with its delivery    | **Supplier's bill** on the batch in **Pharmacy → Medicines**: beside what was entered | owner, pharmacy                  |
| A prescription, on a registered patient | **Prescriptions** on the patient's page                                               | owner, front desk, pharmacy, lab |

The assistant first sends the photo to the link's address with `/photos` at the end (`<app>/api/assistant/photos` with the header), one photo a request, as JPEG, PNG or WebP. It gets back an id and names it in `prepare`; `save` keeps the photo. For a prescription, give it the patient number. The summary names the patient the app has under that number: check that it is the right one. An assistant that cannot send a file can still save the changes, without the photo.

A prescription can also be added without an assistant: **Add prescription** on the patient's page.

The app keeps a smaller copy as WebP, without the photo's hidden data such as the place it was taken. Only the owner can remove one, and it cannot be brought back. Nothing is removed by itself. When the room for photos is full, new ones are refused.

## Tried with a real assistant

On 30 December 2026 with Instinct, over iMessage, on a copy of the app with made-up data. It did not add the link as an MCP server but used it over plain HTTP. One try of each:

| Sent                                                                | What it did                                                                                                               |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| A photo of a supplier's bill, slightly turned, with three medicines | Read all three lines right, used the two medicines that were there, added the third, and kept the photo with the delivery |
| A voice note of 8 seconds: one new price, one changed price         | Understood both, and asked whether "Plaster" was a new line or the "Dressing" already on the list                         |
| A video of 18 seconds: a strip in view, the delivery told by voice  | Took the month of manufacture from the picture and the number of strips from the voice; batch, expiry and MRP right       |
| A photo of a prescription, with the patient number and the date     | Showed the patient's name, and kept the photo on the patient's page                                                       |

It asked before every save. The voice was a computer's, clear and without noise, and the photos were drawn, not taken in a shop: expect more mistakes with real ones.

## Connect a client that sends headers

Use `<app>/api/assistant` as the address, with the header `Authorization: Bearer <token>`. The token is the last part of the link. This keeps the token out of the hosting's request log.

**While any link in the address form is in use, never add a log drain or a viewer to the hosting project.** The request log holds the address, and the address holds the token.

## The tools

A link has the reading tools of its areas, plus `prepare` and `save`.

- `find_medicines`: medicines by part of the name, with their newest batches, without counts.
- `list_doctors`: doctors with fees and weekly sittings, without the share.
- `list_prices`: one price list, OPD, IPD or lab.
- `prepare`: checks changes and answers with a summary and a draft id. It saves nothing in the clinic's records. A new draft replaces the one before. It takes the ids of uploaded photos: `billPhotos` with stock changes, or a `prescription` change.
- `save`: saves a draft, all of it or nothing.

Uploading a photo is not a tool: it is a request of its own to the upload address.

## Limits

| What                                          | Limit                                                     |
| --------------------------------------------- | --------------------------------------------------------- |
| Working links                                 | 20                                                        |
| Name of a link                                | 40 characters                                             |
| A link without use                            | stops for good after 30 days                              |
| Turned off or expired links in the list       | shown for 30 days                                         |
| Requests of one link                          | 120 in 10 minutes                                         |
| `prepare` or `save` of one link               | one at a time; another is refused at once                 |
| Size of a request                             | 150,000 bytes                                             |
| Size of a photo                               | 4,000,000 bytes and 50 million pixels                     |
| Photos of one link                            | 40 in an hour, 100 in 24 hours                            |
| Photos sent at once, by all links             | one is opened and 10 wait; another is refused at once     |
| An upload nothing is saved with               | 60 minutes, longer while its draft can be saved           |
| Photos of a supplier's bill in one draft      | 8                                                         |
| Prescriptions in one draft                    | 10, of 4 photos each; the same patient and date once      |
| Date on a prescription                        | 2000-01-01 to today                                       |
| All photos together                           | `PHOTO_STORAGE_MB`, 400 MB when unset                     |
| Changes in one draft                          | 100                                                       |
| New patients in one draft                     | 10                                                        |
| Drafts                                        | 60 in an hour                                             |
| Patients checked, new ones and prescriptions  | 100 in 24 hours                                           |
| Changes saved                                 | 500 in 24 hours                                           |
| A draft can be saved                          | for 30 minutes, once, until a newer one replaces it       |
| An expired draft                              | emptied at the next `prepare` of any link                 |
| A draft's row                                 | deleted at the first `prepare` of any link after 24 hours |
| Medicines from `find_medicines`               | 20, each with its 10 newest batches                       |
| Text searched by `find_medicines`             | 2 to 60 characters                                        |
| Look-alikes told for one new patient          | 5                                                         |
| Sittings added, changed or removed per doctor | 14 of each in one change                                  |
| A price on a list                             | ₹0.01 to ₹10,00,000                                       |
| GST rate of a medicine                        | 0, 5 or 18%, as on the Medicines screen                   |

For the limits of changes, each weekday of an added sitting and each changed or removed sitting counts as one, beside the change of the doctor itself. Save more than 100 in parts: prepare and save one, then the next.

Saving a draft again gives the first result. If a batch that was shown as new has come in at the desk before you say yes, nothing is saved and the assistant prepares again.

A new patient who looks like one already registered is saved only after you say to add them all the same. The assistant is told the patient number, not why they look alike. Two people with the same name and sex are prepared and saved one after the other.

A new doctor has a share of 0% until the owner sets it in the app.

## If a link gets lost

Whoever has the link can, within that person's rights:

- add stock, add and change medicines, doctors and prices, remove a doctor's sittings and register new patients;
- read the medicine names and batches, the doctors and the price lists;
- learn the patient number of someone who looks like a patient they send. Someone who knows a person's name, or guesses a phone number, can learn whether such a patient is registered, and roughly their age, by asking again and again, within the limit of 100 a day;
- send photos and put them on deliveries and patients, and learn the name of the patient with a number, within the limit of 100 a day. With an uploaded photo they can also learn from refused requests whether a number is taken.

They cannot otherwise read patient records, bills or payments, see a kept photo, stock counts or a doctor's share, remove a doctor, medicine, price or photo, lower stock, or reach staff and settings.

What to do:

1. Turn the link off in **Settings → Assistants**. It stops at the next request and cannot be turned on again. Removing the person's access also stops it, but only until they have access again. Turning it off also empties its unsaved draft and deletes its uploads. Photos already kept stay. Drafts that expired, with the details of new patients in them, are emptied at the next `prepare` of any link, so while nobody uses a link the last ones stay in the database.
2. Look in **Reports → Audit log** for entries marked "through the assistant link", and correct what is wrong. The owner removes a wrong photo on the delivery or patient page.
3. Make a new link.

## Abuses and their tests

The test files are `tests/services/assistant-mcp.test.ts`, `tests/services/assistant-links.test.ts`, `tests/services/assistant-photos.test.ts`, `tests/services/photos.test.ts`, `tests/services/auth-proxy.test.ts`, `tests/e2e/assistants.spec.ts` and `tests/e2e/demo-public.spec.ts`. The defences are in [the rules](spec.md), section 6.

| Abuse                                                                                      | Tests                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Guessing a link                                                                            | `every bad token gets the same 404, and a malformed one asks no database`; `the database holds the hash of the token and nowhere the token`                                                                                                                                                                                                                                                                                                                  |
| A leaked link                                                                              | `no answer, summary or refusal has a stock count or a share`; `turning a link off stops the very next request; too many get 429`; `after 31 days without use a link has expired, and stays so`; `the audit log names the link behind an entry, and says what was done`                                                                                                                                                                                       |
| Doing more than the person may                                                             | `a tool or a change outside the areas is refused, also after a change of role`; `a new role counts from the next request on; a temporary password stops nothing`; `the link of a person without access can be turned off, and stays off`; `the link of a person who lost access opens nothing`                                                                                                                                                               |
| Finding out who is a patient                                                               | `a look-alike is added only when asked for, and only the number is told`; `a refused prepare names no look-alike`; `ten patients fit in one prepare, and nobody twice`; `a link checks 100 new patients in 24 hours, saved or not`                                                                                                                                                                                                                           |
| Two links registering the same person at once                                              | `two links do not register the same person at the same moment`; `someone alike registered since prepare stops the save, whatever is asked`                                                                                                                                                                                                                                                                                                                   |
| One link blocking the app for staff                                                        | `a link works on one prepare or save at a time and refuses the others at once` (only on a real Postgres); `every weekday of a sitting counts as a change, and so does a changed or removed one`                                                                                                                                                                                                                                                              |
| A summary that looks different from what is saved                                          | `no text can break the summary or the database`; `a Hindi name with a joiner is kept as it is written`; `a medicine can have the GST rates of the Medicines screen, and no other`                                                                                                                                                                                                                                                                            |
| A photo or document telling the assistant to save                                          | `the instructions ask for a yes before save, and name the limits`; `a new medicine with a batch is saved as shown, and only by save`; `no text can break the summary or the database`                                                                                                                                                                                                                                                                        |
| Flooding, large bodies, filling the database                                               | `a web page, a wrong type and a large body are refused in this order`; `request 121 in ten minutes is refused, and after them the count starts again`; `a link prepares 60 drafts an hour`; `a link saves 500 changes in 24 hours; what is not saved does not count`; `cleaning empties the expired drafts of all links and deletes those older than 24 hours`                                                                                               |
| Saving twice, another link's draft, a stale draft, a delivery already typed in at the desk | `saving twice adds the stock once and gives the first result again`; `two saves of one draft at the same time make one delivery`; `an unknown draft and another link's are the same: no such draft`; `after 30 minutes a draft cannot be saved`; `only the newest draft can be saved`; `a batch that came in since prepare is not added a second time`; `a batch that comes in at the very moment of the save is not added either` (only on a real Postgres) |
| A web page calling it                                                                      | `a web page, a wrong type and a large body are refused in this order`                                                                                                                                                                                                                                                                                                                                                                                        |
| Secrets or patient details left behind                                                     | `a failing database gives 500 and says nothing about itself, here or in the log`; `no refusal contains the token`; `a saved draft keeps numbers and no names`; `the address of an assistant link does not come through the proxy, all others do`; `a prepare of any link, also a refused one, empties the expired drafts of all`; `turning a link off empties its draft, and none is kept after that`                                                        |
| Staff making or reading links                                                              | `nobody but the owner opens the assistant links`; `only the owner makes, lists and turns off links`; `the message with the link is shown once, and not lost by a slip`                                                                                                                                                                                                                                                                                       |
| Handing out a working link in the public demo                                              | `no assistant link is made, and the address for them answers nobody`; `in the public demo there is nothing here`; `no link can be made in the public demo`                                                                                                                                                                                                                                                                                                   |
| Injection through a text field                                                             | `no text can break the summary or the database`                                                                                                                                                                                                                                                                                                                                                                                                              |
| An oversized upload, with or without a length                                              | `a photo of more than 4,000,000 bytes is refused, with and without a length`                                                                                                                                                                                                                                                                                                                                                                                 |
| A file that is not a photo, or a picture built to exhaust memory                           | `what is not a JPEG, PNG or WebP is refused, whatever it calls itself`; `a picture of too many pixels is refused before it is opened`; `photos sent at once are opened one at a time, 10 wait, and a broken one holds up none`                                                                                                                                                                                                                               |
| Location or hidden data in a photo; a file that is two things at once                      | `a photo is made smaller, loses its location and is kept as WebP`                                                                                                                                                                                                                                                                                                                                                                                            |
| Filling the database with photos                                                           | `a link sends 40 photos an hour and 100 in 24 hours`; `when the room is full a photo is refused`; `an upload that nothing was saved with is gone after 60 minutes; one a draft holds lasts as long as the draft`; `turning a link off deletes its uploads that nothing was saved with`                                                                                                                                                                       |
| A lost link reading photos                                                                 | `no answer of a link has a photo, and what is kept of a saved draft has no name`                                                                                                                                                                                                                                                                                                                                                                             |
| Learning names by trying patient numbers                                                   | `an unknown patient number is refused, and no refusal has a name`; `a prescription counts as a patient checked: 100 in 24 hours with the new patients`; `a draft holds only its link's own uploads, and saves only what it holds`                                                                                                                                                                                                                            |
| Another link's photo, a kept one, an unknown id                                            | `another link's photo, an unknown one and a kept one are the same: not there`; `a save whose photo has gone saves nothing of the draft`                                                                                                                                                                                                                                                                                                                      |
| A web page calling the upload; the public demo                                             | `an upload needs a link that may keep photos; a bad token gets the same 404; a web page and the public demo get nothing`                                                                                                                                                                                                                                                                                                                                     |
| Staff opening or removing a photo they may not                                             | `a bill photo is opened by the owner and the pharmacy, a prescription by everyone with the patients, and nobody else`; `only the owner removes a photo, and the log says so`                                                                                                                                                                                                                                                                                 |
| The token of an upload in a log                                                            | `the address of an assistant link does not come through the proxy, all others do`; `an expired link is told so, and a failure tells and logs nothing of the link`                                                                                                                                                                                                                                                                                            |
| Hammering the public address to use database hours                                         | `a malformed token is refused without asking the database`; `%s is not public`                                                                                                                                                                                                                                                                                                                                                                               |

## The risk that remains

A spoken batch number or amount is easily misheard: the instructions ask the assistant to repeat it, and only you can check it.

The app cannot see the chat. It cannot tell whether you said yes. It makes saving take two calls, writes the summary itself and tells the assistant that only you can say yes. An assistant that ignores this, or is fooled by a photo or document, can save without asking. The limits above bound the damage, and the audit log names the link. Turn off a link you do not trust.

## MCP

The server speaks streamable HTTP and versions `2026-07-28` (no handshake), `2025-11-25`, `2025-06-18` and `2025-03-26`. A request that names no version is taken as `2025-03-26`.

Two differences from the specification:

- A POST need not list both `application/json` and `text/event-stream` in `Accept`. The answer is always JSON.
- Batches of messages are refused with status 400, although revision `2025-03-26` has them. Later revisions do not.

A GET returns the instructions as text; there is no event stream.
