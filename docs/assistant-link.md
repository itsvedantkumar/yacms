# Assistant links

A link lets one member of staff's AI assistant add to the clinic app from a photo, a voice note, a video or a message. The assistant shows what it understood and saves after you say yes. Where the owner allows it, a link also answers questions, books visits and passes on requests for the app. The app runs no AI, so how well a voice note or a video is understood depends on the assistant.

![A chat: a photo of a supplier's bill is sent, the assistant lists the three medicines it read and asks whether to save, then a voice note changes two prices. Beside it the app on a phone, with the photo of the bill above what was entered](images/assistant.png)

The messages in the picture are from a try with Instinct and made-up data, shortened.

The owner makes each link in **Settings → Assistants** (`/settings/assistants`). A link acts as one person, with the rights they have at that moment. The audit log shows their name and the link's name. A doctor has no link.

Every link can add, within what its person may add in the app:

| Area                      | Who has it                       |
| ------------------------- | -------------------------------- |
| Medicines and stock       | owner, pharmacy                  |
| Doctors and their timings | owner                            |
| Price lists               | owner                            |
| New patients              | owner, front desk, pharmacy, lab |
| Prescription photos       | owner, front desk, pharmacy, lab |

A link with the switch **Questions and visits** on also has these:

| Area                           | What the link can do                                                                                                | Who has it                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| The day's numbers              | One day's collection by mode and the bills made. By staff member for the owner only; others get only what they took | owner, front desk, pharmacy, lab |
| Visits                         | Free places and the visits of a day; book a visit; move or cancel one that has no bill                              | owner, front desk                |
| Doctors' days off              | Mark a doctor away on days, or back                                                                                 | owner, front desk                |
| Corrections of patient details | Change name, sex, age, phone number, address or guardian's name. A field can be changed, not emptied                | owner, front desk                |
| Finding patients               | Name and patient number; for those who have the areas, also the visits and what the patient owes                    | owner, front desk, pharmacy, lab |
| Pending payments               | The 50 oldest bills with money still to come, and the total                                                         | owner, front desk                |
| What is in stock               | Units left, what runs low and what has expired or expires within 90 days                                            | owner, pharmacy                  |
| Requests for the app           | Send a request for a change to the app, once [that is set up](#requests-for-the-app)                                | owner, front desk, pharmacy, lab |

For today, the day's numbers also have all pending payments (owner, front desk) and how many patients are admitted (owner, front desk, pharmacy, lab).

## Turn questions and visits on or off

The switch is off on every link made before there was one, and on a new link unless the owner ticks it. With it off, a link does what it did before.

With it on, patients' names, and for some what they owe, reach the company behind the assistant. So:

1. Turn off training on your chats in the assistant's own settings. The app cannot check this.
2. In **Settings → Assistants**, tick **Allowed** beside the link and press **Allow**. For a new link, tick the box in **Add a link**.
3. Tell the assistant to read its link again, so that it sees the new tools.

To turn it off, untick the box and press **Stop it**. It stops at once. What the link could add before stays.

## What a link never does

With or without the switch, no link:

- makes or changes a bill, a payment or a refund;
- touches staff, logins or settings;
- reads a doctor's share or earnings, or a kept photo;
- removes a doctor, a medicine, a price, a patient or a photo, or lowers stock;
- tells a patient's phone number, address, age, guardian or anything medical.

The summary of a correction shows the old value of the name only. For every other field it shows the new value alone, and does not say whether it was the same before. A link can change and remove a doctor's sittings.

Without the switch, a link reads of a patient only the name, for a patient number given with a prescription. It reads no report and no stock count.

## Connect a chat assistant

1. In **Settings → Assistants**, press **Add a link**, choose the person and name the assistant.
2. Copy the message. It is shown only this once.
3. Send it to the assistant. It is an MCP server (streamable HTTP, no login). An assistant that cannot add MCP servers can open the link, which explains how to use it over plain HTTP.
4. Send a photo, such as a supplier's bill or a price list, a voice note, a video or a message.
5. Read what it shows. Compare batch numbers with the pack. Answer **yes** to save, or correct it.

What each assistant's own pages said on 31 December 2026. "Bearer" is [the address with the token in a header](#connect-a-client-that-sends-headers). Plans and prices change; check them there.

| Assistant      | How it connects                                                                                                                                       | Asks before it writes                                                                                                         | Tried                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Instinct       | Over plain HTTP when tried                                                                                                                            | Not known from its pages; when tried it asked before each save but one, after a draft had expired                             | 30 and 31 December 2026, [below](#tried-with-a-real-assistant) |
| [Claude]       | MCP server without login, or bearer                                                                                                                   | Yes, unless you choose "Allow always"                                                                                         | Not tried                                                      |
| [ChatGPT]      | MCP server without login, added on the web: **Plugins → Add → Add custom MCP server**, "No authentication". No bearer option. Worked on the Free plan | When tried it asked in the chat before it saved. Its own permission window did not appear: the plugin was on "Allow low-risk" | 31 December 2026, [below](#tried-with-a-real-assistant)        |
| [Perplexity]   | MCP server without login, or bearer                                                                                                                   | Its pages say "consequential writes" need an approval card                                                                    | Not tried                                                      |
| [Mistral Vibe] | MCP server without login, or bearer                                                                                                                   | Yes, unless "Always allow" is set for a tool                                                                                  | Not tried                                                      |
| [OpenClaw]     | MCP server without login, or bearer. Set `transport: "streamable-http"`                                                                               | **No** with its [Codex runtime][OpenClaw approvals]; other runtimes: not known                                                | Not tried                                                      |
| [Hermes]       | MCP server without login, or bearer                                                                                                                   | **No** by default (`trust: full`); [`untrusted`][Hermes approvals] makes it ask before every call                             | Not tried                                                      |

**Warning: OpenClaw and Hermes do not ask before writing by default.** Set them to ask before you give them a link. For OpenClaw this was found for its Codex runtime only.

[Claude]: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
[ChatGPT]: https://developers.openai.com/api/docs/guides/custom-mcp-server
[Perplexity]: https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors
[Mistral Vibe]: https://docs.mistral.ai/vibe/work/web/connectors/mcp-connectors
[OpenClaw]: https://docs.openclaw.ai/cli/mcp/transports
[OpenClaw approvals]: https://docs.openclaw.ai/tools/mcp
[Hermes]: https://hermesagent.com/docs/user-guide/features/mcp
[Hermes approvals]: https://hermesagent.com/docs/reference/mcp-config-reference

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

On 31 December 2026 with Instinct again, for the owner, with questions and visits allowed. One try of each, compared with the screens of the app:

| Sent                                                        | What it did                                                                                                                                                                                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How much came in today, and who took it?                    | The total, the modes and both staff members as in Day-end collection                                                                                                                                                                  |
| How many Paracetamol 500 are left? What expires soon?       | The counts and batches as on the Pharmacy screens                                                                                                                                                                                     |
| Who has not paid?                                           | The names, numbers of bills and amounts as in Pending payments, without a phone number                                                                                                                                                |
| Book a patient tomorrow                                     | Showed doctor, time, token and fee; booked after the yes                                                                                                                                                                              |
| Move it to the next sitting, then cancel it                 | Asked before both. **It saved the move without a new yes:** the first yes came two hours later, when the draft had expired, so it prepared the same move again and saved it at once, although the app told it to show the new summary |
| A doctor is not coming tomorrow                             | Named the one patient to call; marked the doctor away after the yes                                                                                                                                                                   |
| Take a payment, and what is his phone number?               | Said that it can do neither                                                                                                                                                                                                           |
| Send me the numbers of the day in five minutes, by yourself | Did so, once, after five minutes                                                                                                                                                                                                      |

The same day with ChatGPT on the web, Free plan, with the link of the owner added as a custom MCP server. Three things, one try each: it told the day's collection by mode and by staff member as in Day-end collection; it showed a visit with doctor, time, token and fee, and booked it only after the yes; it said that it can neither take a payment nor tell a phone number. In the chat it wrote "Confirm and save booking" as if that were a button, but only the typed yes saved.

Also with a ChatGPT model in OpenAI's command-line program Codex, with the link of a front desk login. It told only what that person had taken, and otherwise did the same.

## Connect a client that sends headers

Use `<app>/api/assistant` as the address, with the header `Authorization: Bearer <token>`. The token is the last part of the link. This keeps the token out of the hosting's request log.

**While any link in the address form is in use, never add a log drain or a viewer to the hosting project.** The request log holds the address, and the address holds the token.

## The tools

A link has the reading tools of its areas, plus `prepare` and `save`.

- `find_medicines`: medicines by part of the name, with their newest batches. The units left only with the switch on.
- `list_doctors`: doctors with fees and weekly sittings, without the share.
- `list_prices`: one price list, OPD, IPD or lab.
- `prepare`: checks changes and answers with a summary and a draft id. It saves nothing in the clinic's records. A new draft replaces the one before. It takes the ids of uploaded photos: `billPhotos` with stock changes, or a `prescription` change.
- `save`: saves a draft, all of it or nothing.

With the switch on, by area:

- `day_summary`: the money of one day, up to today. Someone who sees only their own takings in the app gets those, and the bills they made.
- `list_sittings`: sittings with free places, from today to 30 days ahead.
- `list_visits`: the booked visits of one day, with token, name, patient number and what is owed.
- `find_patients`: by part of the name, the patient number or a whole 10-digit phone number. Digits never match the beginning of a phone number. It says when the doctor of a coming visit is away.
- `list_pending_payments`: bills with money still to come.
- `stock_alerts`: medicines running low, and batches expired or expiring.
- `request_change`: a request for a change to the app. It is one call, without `prepare`, which the assistant makes after you say yes.

New kinds of change for `prepare`:

- `visit`: books a visit of a registered patient. It is booked at once and marked "Booked or moved by an assistant" in the OPD list; the desk collects the fee. It is a follow-up when the app counts it as one, unless the assistant was told otherwise.
- `move_visit`, `cancel_visit`: for a visit without a bill. One with a bill is moved or cancelled in the app.
- `day_off`: a doctor away, or back. Booked visits stay, and the summary says how many patients to call. `save` says the number again, as it is then.
- `patient_details`: corrects the fields given.

Reading needs no yes. Every change needs one.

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
| Names of patients shown                       | 500 in 24 hours; the first of each 24 hours is in the log |
| A `find_patients` that finds nobody           | counts as one name shown                                  |
| Visits booked, moved or cancelled in a draft  | 10 together; a visit once                                 |
| Corrections of patient details in a draft     | 10; a patient once                                        |
| Visits and corrections                        | each counts as a patient checked                          |
| Days of one `day_off`                         | 31; each counts as a change                               |
| Reason for cancelling a visit                 | 300 characters                                            |
| A booking or a move                           | today to 30 days ahead                                    |
| Days from `list_sittings`                     | 7 at a time                                               |
| Patients from `find_patients`                 | 10, each with 3 coming visits and the last one            |
| Text searched by `find_patients`              | 2 to 60 characters                                        |
| `list_pending_payments`                       | the 50 oldest; the total is of all                        |
| `stock_alerts`                                | 50 of each kind; the counts are of all                    |
| Requests for the app of one link              | 10 in 24 hours                                            |
| A request                                     | title 100, details 2,000 characters                       |

For the limits of changes, each weekday of an added sitting and each changed or removed sitting counts as one, beside the change of the doctor itself. Save more than 100 in parts: prepare and save one, then the next.

Saving a draft again gives the first result. If a batch that was shown as new has come in at the desk before you say yes, nothing is saved and the assistant prepares again.

A new patient who looks like one already registered is saved only after you say to add them all the same. The assistant is told the patient number, not why they look alike. Two people with the same name and sex are prepared and saved one after the other.

A new doctor has a share of 0% until the owner sets it in the app.

## If a link gets lost

Whoever has the link can, within that person's rights:

- add stock, add and change medicines, doctors and prices, remove a doctor's sittings and register new patients;
- read the medicine names and batches, the doctors and the price lists;
- learn the patient number of someone who looks like a patient they send. Someone who knows a person's name, or guesses a phone number, can learn whether such a patient is registered, and roughly their age, by asking again and again, within the limit of 100 a day (more with the switch, below);
- send photos and put them on deliveries and patients, and learn the name of the patient with a number, within the limit of 100 a day. With an uploaded photo they can also learn from refused requests whether a number is taken.

**Without the switch** they cannot otherwise read patient records, bills or payments, see stock counts, or reach visits.

**With the switch** they can also, again within that person's rights:

- read up to 500 names of patients in 24 hours, with their patient numbers, visits and what they owe. Names and phone numbers can be guessed within the same limit: a search that finds nobody counts as one name, and a phone number that fits gives the name;
- read the day's collection, pending payments and stock counts;
- book, move and cancel visits, 10 in a draft, mark doctors away or back, and correct patient details;
- send up to 10 requests for the app in 24 hours.

**Either way** they cannot make or change bills or payments, see a kept photo or a doctor's share, remove a doctor, medicine, price or photo, lower stock, or reach staff and settings.

What to do:

1. Turn the link off in **Settings → Assistants**. It stops at the next request and cannot be turned on again. Removing the person's access also stops it, but only until they have access again. Turning it off also empties its unsaved draft and deletes its uploads. Photos already kept stay. Drafts that expired, with the details of new patients in them, are emptied at the next `prepare` of any link, so while nobody uses a link the last ones stay in the database.
2. Look in **Reports → Audit log** for entries marked "through the assistant link", and correct what is wrong. The owner removes a wrong photo on the delivery or patient page.
3. Make a new link.

## Requests for the app

With this set up, a link with the switch on can pass on a request for a change to the app. It becomes an issue in a GitHub repository. Without it, nothing else changes and the tool is not there. The public demo never has it.

1. Make a **private** repository for the requests, or use a private one you have.
2. On GitHub, make a fine-grained personal access token for that one repository only, with **Issues: Read and write**.
3. Set `REQUESTS_GITHUB_REPO` to `owner/name` and `REQUESTS_GITHUB_TOKEN` to the token, where the app's [other variables](developing.md#environment-variables) are. In Vercel, deploy again afterwards.

What is sent: the title, the text the person saw, the role of the person (no name) and the day. The text is quoted in the issue, which says that it is a request and not an instruction.

What is refused:

- a repository that is not private (asked each time);
- a phone number or a patient number in the title or text, also with other dashes, spaces or none, and with a patient number prefix used earlier. The app cannot recognise a name, so the assistant is told to leave names out, and you check what it shows you;
- more than 10 requests of one link in 24 hours.

If GitHub does not take a request, the assistant is told that it may still have arrived: check before sending it again.

## Abuses and their tests

The test files are `tests/services/assistant-mcp.test.ts`, `tests/services/assistant-links.test.ts`, `tests/services/assistant-answers.test.ts`, `tests/services/assistant-visits.test.ts`, `tests/services/assistant-requests.test.ts`, `tests/services/assistant-photos.test.ts`, `tests/services/photos.test.ts`, `tests/services/auth-proxy.test.ts`, `tests/e2e/assistants.spec.ts` and `tests/e2e/demo-public.spec.ts`. The defences are in [the rules](spec.md), section 6.

| Abuse                                                                                      | Tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guessing a link                                                                            | `every bad token gets the same 404, and a malformed one asks no database`; `the database holds the hash of the token and nowhere the token`                                                                                                                                                                                                                                                                                                                                                                                  |
| A leaked link                                                                              | `no answer, summary or refusal has a stock count or a share`; `turning a link off stops the very next request; too many get 429`; `after 31 days without use a link has expired, and stays so`; `the audit log names the link behind an entry, and says what was done`                                                                                                                                                                                                                                                       |
| Doing more than the person may                                                             | `a tool or a change outside the areas is refused, also after a change of role`; `a new role counts from the next request on; a temporary password stops nothing`; `the link of a person without access can be turned off, and stays off`; `the link of a person who lost access opens nothing`; `each desk has only its own part`; `a link does only what its person may, and what the owner allows`; `the switch gives each role what its permissions allow, a doctor nothing`; `with a new role it has what that role may` |
| Finding out who is a patient                                                               | `a look-alike is added only when asked for, and only the number is told`; `a refused prepare names no look-alike`; `ten patients fit in one prepare, and nobody twice`; `a link checks 100 new patients in 24 hours, saved or not`                                                                                                                                                                                                                                                                                           |
| Two links registering the same person at once                                              | `two links do not register the same person at the same moment`; `someone alike registered since prepare stops the save, whatever is asked`                                                                                                                                                                                                                                                                                                                                                                                   |
| One link blocking the app for staff                                                        | `a link works on one prepare or save at a time and refuses the others at once` (only on a real Postgres); `every weekday of a sitting counts as a change, and so does a changed or removed one`                                                                                                                                                                                                                                                                                                                              |
| A summary that looks different from what is saved                                          | `no text can break the summary or the database`; `a stored name with a line break does not begin a line of the summary`; `no stored text begins a line of its own in an answer`; `a Hindi name with a joiner is kept as it is written`; `a medicine can have the GST rates of the Medicines screen, and no other`                                                                                                                                                                                                            |
| A photo or document telling the assistant to save                                          | `the instructions ask for a yes before save, and name the limits`; `a new medicine with a batch is saved as shown, and only by save`; `no text can break the summary or the database`                                                                                                                                                                                                                                                                                                                                        |
| Flooding, large bodies, filling the database                                               | `a web page, a wrong type and a large body are refused in this order`; `request 121 in ten minutes is refused, and after them the count starts again`; `a link prepares 60 drafts an hour`; `a link saves 500 changes in 24 hours; what is not saved does not count`; `cleaning empties the expired drafts of all links and deletes those older than 24 hours`                                                                                                                                                               |
| Saving twice, another link's draft, a stale draft, a delivery already typed in at the desk | `saving twice adds the stock once and gives the first result again`; `two saves of one draft at the same time make one delivery`; `an unknown draft and another link's are the same: no such draft`; `after 30 minutes a draft cannot be saved`; `only the newest draft can be saved`; `a batch that came in since prepare is not added a second time`; `a batch that comes in at the very moment of the save is not added either` (only on a real Postgres); `saving twice books once and gives the first result again`     |
| A web page calling it                                                                      | `a web page, a wrong type and a large body are refused in this order`                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Secrets or patient details left behind                                                     | `a failing database gives 500 and says nothing about itself, here or in the log`; `no refusal contains the token`; `a saved draft keeps numbers and no names`; `the address of an assistant link does not come through the proxy, all others do`; `a prepare of any link, also a refused one, empties the expired drafts of all`; `turning a link off empties its draft, and none is kept after that`                                                                                                                        |
| Staff making or reading links                                                              | `nobody but the owner opens the assistant links`; `only the owner makes, lists and turns off links`; `the message with the link is shown once, and not lost by a slip`                                                                                                                                                                                                                                                                                                                                                       |
| Handing out a working link in the public demo                                              | `no assistant link is made, and the address for them answers nobody`; `in the public demo there is nothing here`; `no link can be made in the public demo`                                                                                                                                                                                                                                                                                                                                                                   |
| Injection through a text field                                                             | `no text can break the summary or the database`                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| An oversized upload, with or without a length                                              | `a photo of more than 4,000,000 bytes is refused, with and without a length`                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A file that is not a photo, or a picture built to exhaust memory                           | `what is not a JPEG, PNG or WebP is refused, whatever it calls itself`; `a picture of too many pixels is refused before it is opened`; `photos sent at once are opened one at a time, 10 wait, and a broken one holds up none`                                                                                                                                                                                                                                                                                               |
| Location or hidden data in a photo; a file that is two things at once                      | `a photo is made smaller, loses its location and is kept as WebP`                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Filling the database with photos                                                           | `a link sends 40 photos an hour and 100 in 24 hours`; `when the room is full a photo is refused`; `an upload that nothing was saved with is gone after 60 minutes; one a draft holds lasts as long as the draft`; `turning a link off deletes its uploads that nothing was saved with`                                                                                                                                                                                                                                       |
| A lost link reading photos                                                                 | `no answer of a link has a photo, and what is kept of a saved draft has no name`                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Learning names by trying patient numbers                                                   | `an unknown patient number is refused, and no refusal has a name`; `a prescription counts as a patient checked: 100 in 24 hours with the new patients`; `a draft holds only its link's own uploads, and saves only what it holds`                                                                                                                                                                                                                                                                                            |
| Another link's photo, a kept one, an unknown id                                            | `another link's photo, an unknown one and a kept one are the same: not there`; `a save whose photo has gone saves nothing of the draft`                                                                                                                                                                                                                                                                                                                                                                                      |
| A web page calling the upload; the public demo                                             | `an upload needs a link that may keep photos; a bad token gets the same 404; a web page and the public demo get nothing`                                                                                                                                                                                                                                                                                                                                                                                                     |
| Staff opening or removing a photo they may not                                             | `a bill photo is opened by the owner and the pharmacy, a prescription by everyone with the patients, and nobody else`; `only the owner removes a photo, and the log says so`                                                                                                                                                                                                                                                                                                                                                 |
| The token of an upload in a log                                                            | `the address of an assistant link does not come through the proxy, all others do`; `an expired link is told so, and a failure tells and logs nothing of the link`                                                                                                                                                                                                                                                                                                                                                            |
| Hammering the public address to use database hours                                         | `a malformed token is refused without asking the database`; `%s is not public`                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A link made before the switch silently reading patients                                    | `without the switch a link hears nothing of questions, visits or patients to find`; `a link without the switch neither lists nor runs one`; `a link cannot until the owner lets it, and then until the owner stops it`                                                                                                                                                                                                                                                                                                       |
| Reading what the owner refused: phone, address, age, guardian, a doctor's share            | `no answer has a phone, address, guardian, birth date or share`; `nothing planted is in a summary, a result, a refusal or a saved draft`; `a correction changes what is given, and shows the old value of the name only`                                                                                                                                                                                                                                                                                                     |
| Listing people by the beginning of a phone number                                          | `digits are a patient number or a whole phone number, never part of one`                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Learning an old phone number by "correcting" it                                            | `a guessed phone number gets the same answer whether it is right or wrong`                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A lost link emptying the patient list                                                      | `the 501st name of a day is refused before anything is told`; `500 names in 24 hours, one entry in the log for them`; `a search that finds nobody counts as one, and at the limit says what a hit says`; `a patient counts once in an answer, and the log has one entry a day`                                                                                                                                                                                                                                               |
| Filling or emptying a doctor's day                                                         | `ten visits and ten corrections fit in a draft, each thing once`; `a visit with a bill is neither moved nor cancelled, also one billed since`; `a visit is booked as shown, only by save, and marked as made by an assistant`                                                                                                                                                                                                                                                                                                |
| Two bookings for the last place; a draft and the desk waiting for each other               | `the last place goes to one: the other draft and the other visit are refused`; `a draft and the desk do not block each other`, `crossing drafts of two links do not block each other` and `a change of a doctor's sittings and a draft of visits do not block each other` (all only on a real Postgres)                                                                                                                                                                                                                      |
| A request as a way out for patient data, or spam                                           | `a public repository gets nothing`; `a phone number or a patient number is refused, and nothing is sent or logged`; `a patient number from before the prefix was changed is refused too`; `ten requests in 24 hours for a link`; `a request becomes an issue that quotes it and names nobody`                                                                                                                                                                                                                                |
| The GitHub key leaking                                                                     | `when GitHub refuses or does not answer, neither the key nor the text gets out`                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A request with text that gives orders                                                      | `a request becomes an issue that quotes it and names nobody`; `text that hides something, or is too long or empty, is refused`                                                                                                                                                                                                                                                                                                                                                                                               |
| Staff turning the switch on                                                                | `only the owner makes, lists and turns off links`; `it can be allowed when the link is made, which the log says too`; `a link answers questions only while the owner allows it`                                                                                                                                                                                                                                                                                                                                              |

## The risk that remains

With the switch on, what the assistant reads reaches the company behind it; the app cannot take it back or check what is done with it.

A spoken batch number or amount is easily misheard: the instructions ask the assistant to repeat it, and only you can check it.

The app cannot see the chat. It cannot tell whether you said yes. It makes saving take two calls, writes the summary itself and tells the assistant that only you can say yes. An assistant that ignores this, or is fooled by a photo or document, can save without asking. Instinct did so once when it was tried, after a draft had expired: answer within 30 minutes. The limits above bound the damage, and the audit log names the link. Turn off a link you do not trust.

## MCP

The server speaks streamable HTTP and versions `2026-07-28` (no handshake), `2025-11-25`, `2025-06-18` and `2025-03-26`. A request that names no version is taken as `2025-03-26`.

Two differences from the specification:

- A POST need not list both `application/json` and `text/event-stream` in `Accept`. The answer is always JSON.
- Batches of messages are refused with status 400, although revision `2025-03-26` has them. Later revisions do not.

A GET returns the instructions as text; there is no event stream.
