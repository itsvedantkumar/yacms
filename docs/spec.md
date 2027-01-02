# Rules

What the app does and must keep doing. Sections 2 to 6 are binding: change the rule here first, then the test, then the code.

## 1. Design

One Next.js app on Vercel, with Postgres as the only source of truth and PGlite (Postgres inside the Node process) for development and tests. The reasons are in [decision 0001](decisions/0001-stack-and-design.md). `src/domain` is pure, `src/services` holds every database write, and every server action goes through `authedAction`.

Every "today", bill date and report day is India time; timestamps are stored as `timestamptz`, calendar days as `date`. Migrations only add, because they run before the new code is live.

Who owns what, and how each part fails:

| Part | Owns | When it fails or is slow |
|---|---|---|
| Postgres (Neon) | The only source of truth: every patient, bill, payment, stock count and kept photo | First request after idle takes up to a few seconds (wake-up). Unreachable: the screen shows `Something went wrong. Nothing was saved. Please try again.`; every write is one transaction, so nothing is half-saved; no automatic retry (a retry could double-charge; `requestId` makes a manual retry safe). Restore: from the database provider's backups |
| Vercel functions | Page rendering, server actions, login checks | Deploy failure: the previous deployment keeps serving, Vercel emails the project owner. Outage: staff cannot use the app; there is no offline mode |
| Browser | Nothing durable: no data is kept in the browser beyond the session cookie and the device cookie | A closed tab or expired login loses only the unsent form |
| WhatsApp (`wa.me`) | Nothing: it only opens a chat with a prefilled message; the server sends nothing | WhatsApp not installed or not signed in on that computer: a bill still has "Copy link" and Print. A welcome or review message that cannot be prepared closes the tab opened for it and shows why |
| GitHub Actions | CI and the 6-hourly uptime check | CI down: no merge (merge only on green). Uptime job late or skipped: a gap in monitoring only |
| Secrets | `DATABASE_URL*` (Vercel env, set by the Neon integration), `HEALTH_KEY` (Vercel env and a GitHub secret) and, in a demo only, the five `DEMO_PW_*` (Vercel env) | Rotation: set the new value on Vercel and GitHub, redeploy |

## 2. Product rules

[Decision 0003](decisions/0003-workflow-improvements.md) adds twelve rules to this section, taken from the leading clinic systems. Where they differ, 0003 wins.

**Money**
- Amounts are integer paise in `bigint` columns (Drizzle `bigint({ mode: 'number' })`). Display with `Intl.NumberFormat('en-IN')`: whole rupees as `₹1,250`, otherwise two decimals.
- Every price is tax-inclusive: what is typed is what the patient pays.
- Line gross: `qty × unit price`; for medicines `Math.round(qty × pack_mrp_paise / pack_size)` so a full pack costs exactly its MRP.
- One discount per bill, typed in rupees, with a mandatory reason when above zero; whoever makes the bill may give it; `0 ≤ discount ≤ sum of discountable gross`. It is spread across discountable lines pro rata: `floor(discount × gross_i / discountable_total)`, then the leftover paise go one each to the lines with the largest fractional remainder (ties: lower line number first).
- `amount_i = gross_i − discount_i`. If the bill is taxed and the line rate is above zero: `taxable_i = Math.round(amount_i × 10000 / (10000 + rate_bp))`, `tax_i = amount_i − taxable_i`; printed as CGST `floor(tax_i / 2)` and SGST the rest. Otherwise `taxable_i = amount_i`, `tax_i = 0`.
- A bill is "taxed" only when the seller has a GST number in Settings: `pharmacy_gstin` for pharmacy bills, `clinic_gstin` for OPD / IPD / lab. A pharmacy bill put on an IPD account is untaxed when `ipd_medicines_exempt` is true (default).
- Bill total = sum of `amount_i` rounded to the nearest rupee (half up); the difference is stored as `round_off_paise` and printed as "Round off".
- Payment modes: `cash`, `upi`, `card`, `bank`. A bill can be paid in several parts and several modes; each payment has an optional reference text. A payment may not exceed the balance (message: `Amount is more than the balance due (₹X).`).
- Cash limit: refuse a cash payment that would bring cash from this patient today, on this bill, or on this admission (deposits plus its bills) to Rs 2,00,000 or more. Message: `Cash of ₹2,00,000 or more from one patient is not allowed by income-tax rules. Take the rest by UPI, card or bank transfer.`
- Nothing is deleted. A bill is cancelled (owner, reason); a payment is undone by a refund entry (owner, reason). A cancelled bill keeps its number and prints with a CANCELLED mark.
- Numbers come from `number_series`, gapless, allocated inside the same transaction as the record: `<SERIES>/<FY>/<6 digits>`, e.g. `OPD/26-27/000123` (16 characters). Series: `OPD`, `IPD`, `PH`, `LAB` (bills), `RCP` (payments and refunds), `ADM` (admissions). FY is April to March in IST: 2027-03-31 is `26-27`, 2027-04-01 is `27-28`. The count never starts again: a new year changes only the year in the number, so after `OPD/26-27/000089` comes `OPD/27-28/000090`.
- **Only the owner bills** (a switch in Settings, Staff; off at first). With it on, front desk, pharmacy and lab cannot make OPD, pharmacy or lab bills (also none put on an IPD account) or take a payment on them; the buttons are hidden and a request sent anyway is refused with `Only the owner makes bills and takes payments here.`. They still book visits without a fee, and open, print and share bills. IPD charges, deposits, discharge with its final bill and payments on IPD bills stay with the front desk. The setting is read with the user on every request.
- Double-click safety: every create-bill, discharge, payment, refund and stock-in form carries a client-generated UUID `requestId`; a repeat with the same `requestId` returns the first result. Submit buttons are disabled while a request is pending.
- Document title: pharmacy with GST number: "Tax Invoice" (all lines taxed), "Bill of Supply" (none taxed), "Invoice-cum-Bill of Supply" (mixed); pharmacy without: "Cash Memo". OPD / IPD / lab with `clinic_gstin`: same three rules; without: "Bill cum Receipt". Payment slips: "Receipt"; deposits: "Deposit receipt"; refunds: "Refund voucher". The title and seller GST number are stored on the bill when it is made.

**Patients**
- Required: name, sex, age. Optional: phone (10 digits starting 6 to 9), address, guardian name. Age is typed as years (0 to 120) plus optional months; stored as `dob` with `dob_estimated = true`, or an exact date of birth can be typed instead.
- Patient ID: `<uhid_prefix>-<6 digits>` from sequence `patient_uhid_seq`, e.g. `PT-000001`. Never reused, never edited.
- Before saving a new patient with a phone number already on file, the form lists those patients ("Already registered? Pick one") with a "No, register as new" button.
- Changing the details of a patient changes them on every bill and receipt printed from then on, so each change is in the audit log.
- "New visit", "New sale", "New lab bill" and "Register" stand beside the title of the screens where that work starts, and open an empty form. A form that takes a patient or a medicine from the address starts again when the address changes.
- Alt+N (Option+N on a Mac) opens the empty form of this desk's main job from any screen: a new visit, sale or lab bill, or "Add stock" for a pharmacy that may not bill. On that same form with something typed it asks first (`Start again? What you typed is lost.`). It does nothing while a dialog is open. The button's tooltip says so.
- The patient search is at the top of every screen, except for a doctor. It finds from 2 characters on, and a pick opens the patient. Whoever may see pending payments sees what each patient owes: open bills they may read, and today's visits without a bill. For everyone else the server sends 0. The last line registers someone new with the name typed. What is typed is in no address, because addresses stay in the hosting's log and the browser's history: `/patients?s=` and `/patients/new?s=` hold it sealed (`src/auth/sealed-text.ts`), with a key that only the same sign-in has. An address that cannot be read any more says "Please search again at the top."
- A screen that opens has the focus in its first box, or else on its content, so that Tab goes on from there. After a full page load the first Tab is "Skip to content".
- Search: 2 to 60 characters; digits only matches phone prefix or the numeric part of the ID; text starting with the prefix matches the ID exactly; anything else is a case-insensitive name contains-match (`%` and `_` escaped); 20 results, by name.

**Messages to patients**
- A patient with a phone number, registered in the last 7 days and not yet welcomed, has "Send welcome on WhatsApp" on the patient page and on the visit-booked screen.
- A visit dated today or earlier that is not cancelled, of a patient with a phone number, has "Ask for a Google review" when a review link is saved; afterwards it says "Review asked".
- Such a visit also has "Show review code", before and after the request: a window with the saved review link as a square code for the patient's phone. Showing it records nothing.
- The buttons record that the message was opened (and in the audit log) and return a `wa.me` address with the text typed in. A person sends it in WhatsApp; the app cannot tell whether that happened.
- The owner may write other texts in Settings, at most 600 characters; `{name}`, `{patient_id}`, `{clinic}`, `{phone}` and `{link}` are filled in. A review text needs `{link}`. A text that uses `{phone}` needs the clinic's phone number; the built-in welcome leaves the number out without one. The review link starts with `https://`.

**Doctors and OPD**
- A doctor has: name, speciality, qualification, registration number, new-visit fee, follow-up fee (default 0), follow-up window in days (default 7), share percentage, active flag.
- A sitting is one weekly OPD session of a doctor: weekday, start time, end time, maximum patients. A doctor can have several a day. "Doctor away" marks one whole date as closed for a doctor.
- Open sittings for a doctor and date: active sittings on that weekday, doctor not away, booked count below the maximum, date from today to today + 30 days. Today's sittings stay open until midnight. Full or closed sittings are listed greyed with the reason ("Full 20/20", "Doctor away") and cannot be chosen.
- Booking gives the next token number for that sitting and date (starts at 1; cancelled tokens are not reused). A patient cannot be booked twice in the same sitting and date.
- Visit type is `follow_up` when the patient's latest non-cancelled appointment of type `new` with the same doctor is dated within the doctor's follow-up window before the visit date, else `new`; staff can switch it, and a follow-up booked outside the window is in the audit log. The fee follows the type. A Rs 0 follow-up still makes a bill (the token slip).
- "Book and collect fee" (default for today; only for whoever may bill, else there is one "Book visit" button and the note `Fee not collected. The owner takes the fee.`) books and makes the OPD bill in one step; "Book only" (default for future dates) books without a bill, and Home and the OPD list then show the fee in amber with a "Collect" button. A visit that costs nothing shows "No fee" and is not counted as waiting. On a phone the amount and the payment mode stand above the main button that records them.
- OPD bill lines: the consultation, services from the OPD price list, and "Other item" (free text + amount).
- "Collect" is the one window for a fee or a balance: amount, mode (Cash first) and one button that names the sum. "Discount, part payment or change" opens the rest in it: discount with reason, items, amount received, change, reference number, split. Without the right to bill or to take that payment there is no button, and the server refuses.
- A visit can be moved until its day (India time) is over, not later: it may have been used, and its bill would then pay for a second one. Someone who did not come gets a new visit, and the owner refunds the old bill or the desk gives a discount with a reason.

**IPD**
- Admit: patient, admitting doctor, room / bed (free text), attendant name and phone. One open admission per patient. Gets an `ADM` number.
- During the stay: add charges (IPD price-list service with quantity, or "Other item"; a service flagged "doctor fee" requires choosing the doctor); remove a charge with a reason; take deposits (each gets an `RCP` receipt); pharmacy and lab can put bills "on IPD account".
- "Interim bill" is a printable, unnumbered running statement: charges, on-account pharmacy and lab bills, deposits, balance.
- The final bill prints the admission number, when the stay began and ended, and the day of each charge, pharmacy bill and lab bill. The days are read from the admission: a bill line stores none. If the lines are not those of the charges, they print without a day.
- "Discharge and make final bill" creates one `IPD` bill: a line per charge, plus one non-discountable `linked_bill` line per on-account pharmacy / lab bill (description "Pharmacy bill PH/26-27/000045", amount = that bill's total). Deposits attach to the final bill as payments; the form takes a discount and a final payment. If deposits exceed the total the bill shows "Refund due ₹X" and the owner records the refund. No charges can be added after discharge.
- Owner cancelling a final bill reopens the admission, turns its payments back into deposits and frees the on-account bills. An on-account bill already inside a final bill cannot be cancelled on its own (`Cancel the IPD final bill first.`).
- Room days are entered by hand as a quantity; the admission page shows "Days admitted: N" as a guide.

**Discharge summary**
- One per admission: date of discharge, discharge type (routine discharge, LAMA, DOPR or referred to higher centre), vitals (temperature, pulse, BP, respiratory rate, SpO2), diagnosis, treatment given, medicines to take home (name, dose, when, for how long; at most 30) and follow-up. A new one starts with the owner's texts from Settings.
- The front desk and the doctors write and save drafts. A doctor sees only the patients admitted under them; another patient's summary is "Admission not found.". Two people saving: the second is refused and keeps what was typed.
- Only a login linked to an active doctor signs: a doctor for their own patients, an owner for any stay. Signing needs the date of discharge (not before the admission, not in the future), the discharge type, diagnosis, treatment and follow-up, and the signer's own password again (the public demo asks none). Five wrong tries in 15 minutes and it waits, apart from sign-in; a new password from the owner ends the wait.
- Only a signed summary is a paper: A4, with "Signed by" name and qualification, registration number, date and time, as the doctor list had them then. It names the discharge type after the dates; one signed before there was a discharge type prints without it. A signed one is never changed: it also keeps the patient's name, sex and date of birth, the doctor of the stay and the clinic's details as they were at the signature. "Correct summary" (the signer or an owner) starts a new version, which takes the details of the day it is signed; the earlier ones stay and print marked as replaced; a corrected one carries no mark.

**Pharmacy**
- Medicine: name, manufacturer, HSN (default `3004`), GST rate (default 5%), Schedule H1 flag, unit word (default `tablet`), reorder level.
- Stock comes in as a batch: batch number, manufacturing date (month and year, stored as the first day of that month), expiry (month and year, stored as the last day of that month), units per pack, pack MRP, packs received, supplier. Stock is counted in units.
- The forms ask for the manufacturing date; a month to come, or after the expiry, is refused. More of a batch already in stock must have the same expiry, manufacturing date, pack size and MRP. Batches received before the date was asked have none; it can be added or corrected on the medicine's page.
- "Add medicine" on the medicine list takes the first stock too: both are saved, or neither. The list has one row for each batch in stock (batch, Mfg., expiry, MRP, in stock).
- A sale line is a medicine and a quantity in units. The server picks batches earliest-expiry-first among non-expired batches with stock, splitting across batches into several bill lines when needed. Not enough stock: `Only N <unit> of <name> in stock.` Expired batches are never sold.
- Each line prints batch, expiry, manufacturer and HSN. A bill with any H1 medicine requires the prescriber (a clinic doctor, or a typed name and address).
- Pay at the counter, or put it on the IPD account (offered only when the patient is currently admitted, and then ticked already).
- Stock adjustment (damage, count correction, expiry write-off) needs a reason and is logged. Cancelling a pharmacy bill returns its stock.
- Pharmacy home shows "Running low" (total on hand at or below reorder level) and "Expired or expiring soon" (batches expired or expiring within 90 days, with stock).
- Schedule H1 register: date range; columns date, bill number, patient, prescriber, medicine, batch, quantity. A clinic doctor is marked "at this clinic"; on paper the head has the names of the pharmacy and the clinic, their address and the drug licence number.

**Lab**
- Lab tests are price-list services with department `lab`. A lab bill is a patient plus ticked tests; pay at the counter or put on the IPD account.
- Each lab bill has a status: `sample_pending` → `sample_taken` → `report_ready`. The lab worklist shows bills not yet `report_ready`, oldest first, with one button for the next step. No result values are stored.

**Receipts and sharing**
- `/bills/[id]/print` and `/payments/[id]/print` are print layouts (single column) with a "Print" button calling `window.print()`. Every further sheet of a bill, interim bill or statement begins with the patient's name and ID and the bill or admission number, and the total stays with all that is below it. Safari repeats nothing from sheet to sheet, so its prints say it once more at the end.
- Paper sizes. Receipts and refund vouchers of a stay, interim bills and IPD final bills (also from a share link) are a quarter of an A4 sheet, 105 × 148.5 mm, with 93 mm of text; the A4 is cut before it goes into the printer, and a long bill goes on onto further quarter sheets. The discharge summary is a full A4 (190 mm of text). Everything else is 148 mm wide with no `@page` size, so A4 and A5 both work. A browser that ignores the quarter page size prints the narrow column at the top left. Where a quarter sheet or a summary goes on, the bottom margin has "Page 1 of 3"; Safari leaves it out.
- A bill print shows: seller name, address, phone, GST number and drug licence number (when set), document title, bill number, date and time, patient name, patient ID, age / sex, doctor, token number (OPD), lines, discount, tax summary by rate (when taxed), round off, total, amount in words (`to-words`, locale `en-IN`), each payment with mode and date, balance, "Billed by <staff name>", the footer text from Settings.
- "Send bill on WhatsApp" creates a share link and opens `https://wa.me/91<phone>?text=<message>`; message: `<clinic name>: receipt <bill no> for ₹<total>. View: <appUrl>/r/<token>`. Shown only when the patient has a phone number. "Copy link" does the same without WhatsApp.
- A share link is 32 random bytes (base64url); only its SHA-256 is stored; it expires after 30 days. "Turn off links", for whoever may read the bill, ends all links to it at once; they then say what an expired one says. `/r/<token>` shows that one bill's print layout without login, with `Cache-Control: private, no-store`. Unknown token: 404. Expired: a page saying `This link has expired. Please ask the clinic for a fresh copy.`

**Assistant links**
- A link lets one person's AI assistant add to the app from a photo, a voice note, a video or a message. The assistant reads, hears or watches it; the app runs no AI. The owner makes each link, for one member of staff, under a name of at most 40 characters; it is shown once. At most 20 work at a time.
- A link acts as that person, with the rights they have at that moment. Every link adds in five areas: medicines and stock (`stock.manage`), doctors with their timings, and price lists (both `settings.manage`), new patients (`patient.create` and `patient.read`), prescription photos (`patient.read`). It can change and remove a doctor's sittings.
- "Questions and visits" is a switch on each link that only the owner sets (`user.manage`). It is off on a new link unless the owner ticks it, and off on every link made before there was one. With it off, the link reads nothing of a patient but the name, for a patient number given with a prescription, and no report or stock count. With it on, the link also has the areas below that the person's rights allow. Someone who may add nothing (a doctor) has no link and gains none. Turning the switch on or off counts from the next request on, also for a draft that was prepared before.

| Area | Needs | What the link can do |
|---|---|---|
| The day's numbers | `report.own` | `day_summary`: collection of one day by mode, less refunds; by staff member only with `report.all`; bills by department; without `report.all` only what this person took and the bills this person made, and the answer says so; for today, pending payments (`dues.read`) and patients admitted now (`admission.list`) |
| Visits | `appointment.manage`, `patient.read` | `list_sittings` (free places from today to 30 days ahead), `list_visits`; book a visit, move or cancel one that has no bill |
| Doctors' days off | `leave.manage` | Mark a doctor away on days, or back |
| Corrections of patient details | `patient.update`, `patient.read` | Change name, sex, age, phone number, address or guardian's name; a field is changed, never emptied |
| Finding patients | `patient.read` | `find_patients`: name and patient number, with the visits (for `visits`; it says when the doctor of a coming one is away) and what they owe (for pending payments); at most 10 |
| Pending payments | `dues.read` | `list_pending_payments`: the 50 oldest and the total |
| What is in stock | `stock.manage` | `stock_alerts`, and the units left in `find_medicines` |
| Requests for the app | a private GitHub repository is set up | `request_change`: a request for a change to the app, as a GitHub issue |

- No link, with or without the switch, makes or changes a bill, a payment or a refund, touches staff, logins or settings, reads a doctor's share or earnings or a kept photo, removes a doctor, medicine, price or photo, or lowers stock. Of a patient it never tells the phone number, address, age, guardian or anything medical. In the summary of a correction only the name has its old value; every other field has the new one alone, and no answer says whether it was the same before.
- Reading needs no yes. Everything that changes something goes through `prepare` and `save`; only `request_change` is a single call, which the assistant makes after a yes.
- A visit booked through a link is booked at once and marked "Booked or moved by an assistant" in the OPD list, as is one that a link moved. The desk collects the fee. The type of visit is a follow-up when the app counts it as one, unless the assistant was told otherwise, and is fixed at `prepare`, so that the fee shown is the fee booked. Moving or cancelling a visit with a bill is refused: `This visit has a bill. Move or cancel it in the app.`
- Marking a doctor away leaves the booked visits. The summary says how many patients have to be called, and `save` answers with the number at that moment.
- Digits alone find a patient by a whole phone number of 10 digits or by the patient number, never by the beginning of a phone number.
- A link shows at most 500 names of patients in 24 hours (a patient counts once in each answer they are in). A `find_patients` that finds nobody counts as one name, and at the limit it is refused like one that finds somebody. The first of each 24 hours is one entry in the log. At the limit: `This link has shown 500 names of patients in 24 hours, the most it may. Look in the app.`
- At most 10 visits booked, moved or cancelled (together) and 10 corrections of patient details fit in a draft, a visit or the details of a patient once. Each counts as a patient checked. A doctor's day off counts as one change a day, at most 31 days.
- A request for the app goes to the repository in `REQUESTS_GITHUB_REPO` with the key in `REQUESTS_GITHUB_TOKEN`, and only while that repository is private. It is refused with a phone number or a patient number in it, holds no name of staff, and a link sends at most 10 in 24 hours. Without both variables, and in the public demo, the tool is not there.
- A patient number in a request is known by the present prefix or one that a patient's number has, followed by digits, with any dash, a space or nothing between them. A phone number may have spaces, dashes, dots, brackets, `/`, `,` or `_` between its digits. A date, an amount or the number of a bill is not taken for one.
- A voice note or a video is only a way to say a change. The app never receives it and keeps nothing of it. The instructions of a link tell the assistant to say so when it cannot hear or watch one, and to repeat every batch number, date and amount before `prepare`.
- The app keeps two kinds of photo and no other file: the supplier's bill of a delivery, and a prescription on the file of a registered patient. A supplier's bill comes through a link only; a prescription also from the patient's page (below). No PDF is kept.
- A photo is uploaded first, one a request, to the upload address of the link, by a link that may add stock or keep prescriptions. A JPEG, PNG or WebP (told by its first bytes) of at most 4,000,000 bytes and 50 million pixels is taken. It is turned upright, made at most 1800 pixels a side and kept in Postgres as WebP, without its hidden data. One photo is opened at a time in a process of the app and 10 wait; another is refused at once. The answer is an id.
- An upload belongs to its link. It lasts 60 minutes, or longer while a draft that names it can be saved. After that it is emptied, and its row is deleted 24 hours after the upload, so that it still counts as sent; both happen at the next upload or `prepare` of any link, or when a prescription is added on a patient's page. Turning the link off deletes its uploads. Until it is kept, another link's photo, an unknown one, an expired one and a kept one are all "not there".
- `prepare` names uploads and `save` keeps them: `billPhotos` (at most 8) with the stock changes of the delivery, or a `prescription` change with a patient number (all of it, or its digits), at most 4 photos in the order of the pages and the date written on it (from 2000-01-01 to today; today when left out). At most 10 prescriptions fit in a draft, the same patient and date once, and a photo is named once. A photo that is gone at `save` saves nothing.
- The summary of `prepare` names the patient the app has under that number. No refusal has a name. What is saved of a draft has numbers only.
- A bill photo is opened by whoever has `stock.manage` (owner, pharmacy), a prescription by whoever has `patient.read` (owner, front desk, pharmacy, lab). Anyone else is told it is not there. No address of a link returns a photo. Only the owner removes one, for good. Nothing kept is removed by itself.
- All photos together may take `PHOTO_STORAGE_MB` megabytes (400 when unset; 0 keeps none). When they would take more, the photo is refused: an assistant can still save its changes without it, and the patient's page saves nothing.
- "Add prescription" on the patient's page is for whoever has `patient.read`. It takes 1 to 4 photos, the pages of one prescription, and the date written on it (from 2000-01-01 to today; today at first). The browser turns each upright and makes it at most 1800 pixels a side and 1,000,000 bytes, so a photo of up to 50 MB can be chosen. All pages go in one request: all are kept, or none, and the same request again changes nothing. The server treats each like an upload of a link (first bytes, 50 million pixels, one at a time, encoded again as WebP without hidden data).
- A login adds at most 100 photos an hour and 300 in 24 hours. Those of an assistant link do not count.
- On a laptop the window shows the address of this patient as a square code for a phone's camera. It is only an address: the phone needs a login, and without one it goes to the sign-in page and then on to the patient. While the code can be seen, the laptop asks every 4 seconds, for at most 10 minutes, whether a photo has come since the window was opened, and then shows it.
- After saving, a line below the heading names the date of what was saved, because an older prescription can stand behind "Show all prescriptions". The newest date comes first, and of one date what was added last.
- In the public demo no photo can be added.
- Saving takes two calls. `prepare` checks everything by the rules of the services, saves nothing in the clinic's records and answers with a summary and a draft; `save` saves that draft, all of it or nothing. One link runs one `prepare` or `save` at a time; another one at the same moment is refused at once (`This link is still busy with another request. Wait a moment and try again.`). The assistant shows the summary and asks before it saves. The app cannot see the chat, so the asking in between is the assistant's part.
- A draft belongs to one link and can be saved for 30 minutes, once; saving it again returns the first result. Only the newest draft of a link can be saved: a new one ends and empties the one before. A draft's content is also emptied when it is saved, when its link is turned off, and once it has expired at the next `prepare` of any link. Its row goes at the first `prepare` of any link after 24 hours.
- A batch that `prepare` showed as new and that is in stock by the time of `save` is not added again: `save` refuses and asks for a new `prepare`.
- A new patient who looks like one already registered (`findDuplicates`) is saved only with `addLookAlikes: true`. The assistant is told the patient number, not why they look alike. The same name and sex cannot be twice in one draft. Links register new patients one after the other, so that two of them cannot register the same person at the same moment.
- Even so, whoever has a link and knows a person's name, or guesses a phone number, can learn whether such a patient is registered, and roughly their age, by asking again and again: 100 a day through `prepare`, and with the switch on 500 searches or names a day through `find_patients`, which also gives the name for a phone number. With an uploaded photo it can also learn whether a patient number is taken, even from a `prepare` that is refused, which counts only as a request. Without the switch a name comes only with a `prepare` that succeeds.
- In a summary or an answer every stored text stands on one line, also one that was stored with a line break.
- Texts have no control characters, no characters that turn the direction of writing around, and none that draw as a blank or do not show; the joiners U+200C and U+200D, which Indian scripts need, are allowed. A name has a letter or a digit. A GST rate is one that the Medicines screen offers.
- A new doctor has a share of 0% until the owner sets it in the app, and the summary says so.
- A link stops at once when the owner turns it off or the person loses access, and for good after 30 days without use. A temporary password does not stop it.
- Limits for each link: 120 requests in 10 minutes, 60 drafts an hour, 100 changes and 10 new patients in a draft, 100 patients checked (new ones, prescriptions, visits and corrections together), 500 names shown or searches that find nobody, and 500 changes saved in 24 hours, 150,000 bytes a request, 4,000,000 bytes a photo, 40 photos an hour and 100 in 24 hours. Beside the doctor's own change, each weekday of an added sitting and each changed or removed sitting counts as one of the changes.
- The token is 32 random bytes (base64url); only its SHA-256 is stored. It is sent in the address or, better, as `Authorization: Bearer`, which keeps it out of the hosting's request log. Its addresses, the upload address too, do not go through `src/proxy.ts`, because Next.js writes the address of a body over 10 MB that does to the app's own log.
- In the public demo no link can be made and the address answers 404 to everything.

**Statement and reports**
- Patient statement (`/statement/[patientId]`, optional date range, printable): every bill (date, number, department, total, paid, balance, status), every payment and refund, totals by department, total due. Cancelled bills are shown struck through and left out of totals. `linked_bill` lines are left out of the IPD department total so nothing is counted twice. A current admission is shown in its own box: running charges, deposits, not yet billed. Beside it the total is headed "Total of finished bills", and left out while there are none.
- Balance due for a patient = sum of `total − paid` over issued bills that are not on an IPD account.
- Pending payments (`/dues`): issued bills with a balance, oldest first.
- Day-end collection (`/reports/day-end`, date defaults to today): per staff member and mode, payments minus refunds; totals; bills made and their value per department (that of IPD is without the pharmacy and lab bills in the final bills, and says so); discounts given; cancelled bills. A non-owner sees only their own row ("My collection today").
- Doctor-wise (`/reports/doctors`, date range): per doctor, count and amount of bill lines carrying that doctor on issued bills, doctor's share `Math.round(amount × share_bp / 10000)` using the share stored on the line at billing time, and the clinic's share.
- Day-end, doctor-wise and dues each have a "Download CSV" link. Cells starting with `=`, `+`, `-` or `@` are prefixed with `'`.
- Audit log (`/reports/audit`, owner), newest first, 50 a page: logins, failed logins, user changes, settings changes, changed patient details (which ones, not what they say), cancellations, moved visits (old and new date, bill number), follow-ups that no new visit allows, refunds, added and changed medicines (Schedule H1 mark, GST rate and "no longer sold" with the old and new value), stock received (batch, units, MRP), stock adjustments, manufacturing dates changed, bills made and payments taken (by anyone), admissions, charges added and removed, discharges, share links, photos kept and removed, summaries started, signed, reopened and wrong signing passwords, staff renamed or linked to a doctor, the "only the owner bills" switch, welcome and review messages opened, registered patients, assistant links made, turned off, and allowed or stopped from answering questions and changing visits. Of what is done through a link also: a visit booked, a doctor marked away or back, a request for the app, and the first names of patients read in 24 hours. What an assistant saved shows the person and the name of the link. An entry holds no patient's name and no text of a summary or message. It leads to the page of its record; one that is no longer in the database is called "a removed record", without a link.

**Login**
- Username: 3 to 30 characters of `a-z 0-9 . _ -`, stored lower-case. Password: 10 to 128 characters and must not contain the username.
- Hash: Node `crypto.scrypt`, N = 32768, r = 8, p = 3, 32-byte key, 16-byte salt, `maxmem` 64 MiB; stored as `scrypt$32768$8$3$<salt b64>$<hash b64>`; compared with `timingSafeEqual`. An unknown username still runs one scrypt against a fixed dummy hash.
- Wrong login always says `Wrong username or password.` After 5 failed attempts for a username in 15 minutes, or 30 failed attempts from one IP in 15 minutes: `Too many wrong tries. Wait 15 minutes, or ask the owner to reset your password.` IP comes from `x-real-ip`, else the first `x-forwarded-for` entry, else `local`.
- Strangers cannot lock staff out. A browser where that username signed in during the last 180 days has 5 tries of its own in 15 minutes, from all IPs together, whatever strangers do. Once they are used up, or in another browser, from an IP where that username signed in during the last 30 days, only that IP's failures count. Setup counts as a sign-in. A new browser at a new IP has to wait while strangers are guessing.
- Such a browser is known by the device cookie: 32 random bytes, set at every right password and at setup, for 180 days, with the flags of the session cookie; name `__Host-clinic_device`, or `clinic_device` without https. A browser that has one keeps its value, also after signing out. It gives no access. Only its SHA-256 is stored, with the attempt. A password reset by the owner and deactivation make strangers of all browsers of that user; changing the own password does not. A sign-in deletes attempts that no longer count: failures after 15 minutes, the others after 180 days.
- Session: 32 random bytes in the cookie, SHA-256 hex as the `sessions.id`; lifetime 12 hours from login; cookie `HttpOnly`, `SameSite=Lax`, `Path=/`, and when `appUrl()` is https: name `__Host-clinic_session` with `Secure`; otherwise name `clinic_session`. Logout, password change, password reset and deactivation delete that user's sessions. An `APP_URL` on the internet counts as https even when typed with `http://`; only `localhost`, a computer's name and private network addresses stay http.
- After adding staff or making a new password the owner sees what to pass on, once: the sign-in address (from `appUrl()`, never from the request), the username, the temporary password and the step of choosing an own one, with "Copy the steps" and "Send on WhatsApp".
- A doctor's login is linked to one active doctor, an owner's optionally; a doctor has one login. Only an owner sets the link or renames staff. While the doctor is off the list, the login signs for nobody and a doctor sees no summaries, from the next request on. Removing a login's access frees its doctor for another login; given back, it has no doctor until the owner chooses one, and Home says so.
- The owner creates staff with a temporary password; `must_change_password` forces `/choose-password` at first login. Changing a password needs the current one. The owner resets passwords and deactivates staff; the last active owner cannot be deactivated or demoted. There is no self-service reset.
- With env `DEMO_BANNER=1` the sign-in pages have the strip `Demo. Do not enter real patient details.`, in the public demo (`DEMO_PUBLIC=1` as well) `Public demo. Everything here is made up and erased every night.` Signed in, a short form of it stands below the clinic's name in the menu, on every screen.

**Look and wording **
- Who it is for: front-desk, pharmacy and lab staff who are not technical, mostly on a desktop PC, doctors who write and sign summaries, and the owner who may look at reports on a phone. Each screen has one job named in its heading (for example "New visit": book this patient with a doctor and collect the fee); anything that does not serve that job is left off the screen.
- Light theme only, Inter as the font, 14 px base text (16 px in boxes on a phone or tablet), controls 40 px tall and 44 px where fingers press them, at most one blue button per screen, plain labels ("Phone number", "Amount received"), errors next to the field in plain words, Indian number grouping, tabular numerals for money. Status always has a text label (Paid, Part paid, Unpaid, Cancelled, On IPD account), never colour alone.
- Every list has an empty state that says what to do next; every section has `loading.tsx` and `error.tsx` (`Something went wrong. Nothing was saved. Please try again.`).

## 3. Data model (`src/db/schema.ts`)

All primary keys are `integer generated always as identity` unless stated. `→` is a foreign key. `*_paise` columns are `bigint`, not null, `>= 0`.

Enums: `role` (owner, front_desk, pharmacy, lab, doctor); `sex` (male, female, other); `bill_type` (opd, ipd, pharmacy, lab); `bill_status` (issued, cancelled); `item_kind` (consultation, service, lab_test, medicine, custom, linked_bill); `payment_kind` (payment, refund); `payment_mode` (cash, upi, card, bank); `appointment_status` (booked, cancelled); `visit_type` (new, follow_up); `admission_status` (admitted, discharged); `service_dept` (opd, ipd, lab); `lab_status` (sample_pending, sample_taken, report_ready); `stock_kind` (stock_in, sale, sale_cancel, adjust); `photo_kind` (supplier_bill, prescription); `discharge_type` (routine, lama, dopr, referred).

| Table | Columns |
|---|---|
| `clinic_settings` | `id` (always 1, check), `clinic_name`, `address`, `phone`, `clinic_gstin` null, `registration_no` null, `pharmacy_name`, `pharmacy_gstin` null, `drug_licence_no` null, `uhid_prefix` (first value from `clinic.config.ts`), `receipt_footer`, `ipd_medicines_exempt` bool default true, `staff_billing` bool default true (false: only the owner bills), `review_url` null, `welcome_message` null, `review_message` null, `summary_diagnosis_text` null, `summary_treatment_text` null, `summary_follow_up_text` null, `updated_at` |
| `users` | `id`, `username` unique, `full_name`, `role`, `doctor_id` null → doctors, unique, `password_hash`, `must_change_password` default true, `is_active` default true, `created_at`, `last_login_at` null |
| `sessions` | `id` text PK (SHA-256 hex), `user_id` → users (cascade), `created_at`, `expires_at`, `ip`, `user_agent` |
| `login_attempts` | `id`, `username`, `ip`, `device_hash?` (SHA-256 hex of the device cookie), `succeeded` bool, `created_at`; indexes (`username`, `created_at`), (`ip`, `created_at`) |
| `audit_log` | `id`, `at`, `user_id` null → users, `assistant_link_id` null → assistant_links (saved through that link), `action`, `entity` null, `entity_id` null, `detail` jsonb (ids, document and batch numbers, amounts, dates and the names of changed fields; never names of people, what those fields say, or passwords) |
| `doctors` | `id`, `name`, `speciality`, `qualification` null, `registration_no` null, `new_fee_paise`, `follow_up_fee_paise` default 0, `follow_up_days` default 7, `share_bp` 0 to 10000 default 0, `is_active`, `sort_order` |
| `doctor_sittings` | `id`, `doctor_id` → doctors, `weekday` 0 to 6 (0 = Sunday), `start_time`, `end_time` (check end > start), `max_patients` > 0, `is_active` |
| `doctor_leaves` | `id`, `doctor_id`, `date`, `reason` null, `created_by`; unique (`doctor_id`, `date`) |
| `patients` | `id`, `uhid` unique, `name`, `sex`, `dob` date, `dob_estimated` bool, `phone` null, `address` null, `guardian_name` null, `welcomed_at` null, `created_by`, `created_at`, `updated_at`; indexes on `phone`, `lower(name)` |
| `appointments` | `id`, `patient_id`, `doctor_id`, `sitting_id`, `date`, `token_no`, `visit_type`, `status`, `bill_id` null, `review_asked_at` null, `assistant_link_id` null → assistant_links (booked or moved through that link), `created_by`, `created_at`, `cancelled_by` null, `cancelled_at` null, `cancel_reason` null; unique (`sitting_id`, `date`, `token_no`); partial unique (`sitting_id`, `date`, `patient_id`) where status = booked; index (`date`, `doctor_id`) |
| `number_series` | `series`, `fy`, `last_no`; PK (`series`, `fy`) |
| `services` | `id`, `name`, `dept`, `price_paise`, `gst_rate_bp` default 0, `sac` null, `is_doctor_fee` default false, `is_active` |
| `medicines` | `id`, `name`, `manufacturer` null, `hsn` default `3004`, `gst_rate_bp` default 500, `schedule_h1` default false, `unit` default `tablet`, `reorder_level` default 0, `is_active` |
| `medicine_batches` | `id`, `medicine_id`, `batch_no`, `mfg_date` date null (check: not after `expiry`), `expiry` date, `pack_size` > 0, `pack_mrp_paise` > 0, `qty_on_hand` (check >= 0), `supplier` null, `received_on`, `created_by`, `created_at`; unique (`medicine_id`, `batch_no`) |
| `stock_movements` | `id`, `batch_id`, `kind`, `qty_delta`, `bill_id` null, `reason` null, `request_id` uuid null (of the stock-in form, shared by the rows of one delivery), `created_by`, `created_at`; index (`request_id`) |
| `admissions` | `id`, `ip_no` unique, `patient_id`, `doctor_id`, `room` null, `attendant_name` null, `attendant_phone` null, `notes` null, `status`, `admitted_at`, `discharged_at` null, `final_bill_id` null, `created_by`; partial unique (`patient_id`) where status = admitted |
| `admission_charges` | `id`, `admission_id`, `service_id` null, `description`, `qty` > 0, `unit_price_paise`, `gst_rate_bp`, `doctor_id` null, `charged_on` date, `created_by`, `created_at`, `removed_by` null, `removed_at` null, `remove_reason` null |
| `discharge_summaries` | `id`, `admission_id` → admissions, `version` > 0, `revision` default 1, `discharge_date` null, `discharge_type` null, `vitals` jsonb, `diagnosis`, `treatment`, `medicines` jsonb, `follow_up`, `created_by`, `created_at`, `updated_by` → users, `updated_at`, `signed_by` null → users, `signed_at` null, `signer_name` null, `signer_qualification` null, `signer_registration_no` null, `patient_name` null, `patient_sex` null, `patient_dob` null, `doctor_name` null, `doctor_qualification` null, `seller` jsonb null (the last six are filled in at the signature; without them the paper shows what holds now); unique (`admission_id`, `version`); `signed_at`, `signed_by`, `signer_name` all null or all set |
| `bills` | `id`, `bill_no` unique, `request_id` uuid unique, `type`, `status`, `doc_title`, `seller_gstin` null, `taxed` bool, `patient_id`, `doctor_id` null, `prescriber_name` null, `appointment_id` null, `admission_id` null, `on_ipd_account` default false, `settled_in_bill_id` null → bills, `lab_status` null, `subtotal_paise`, `discount_paise`, `discount_reason` null, `taxable_paise`, `tax_paise`, `round_off_paise` (signed), `total_paise`, `paid_paise` default 0, `created_by`, `created_at`, `cancelled_by` null, `cancelled_at` null, `cancel_reason` null; indexes (`patient_id`, `created_at`), (`type`, `created_at`), (`admission_id`) |
| `bill_items` | `id`, `bill_id` (cascade), `line_no`, `kind`, `description`, `qty`, `unit_price_paise`, `gross_paise`, `discount_paise`, `amount_paise`, `gst_rate_bp`, `taxable_paise`, `tax_paise`, `hsn_sac` null, `service_id` null, `medicine_id` null, `batch_id` null, `batch_no` null, `expiry` null, `manufacturer` null, `schedule_h1` bool default false (as it was at the sale), `doctor_id` null, `share_bp` null, `linked_bill_id` null |
| `payments` | `id`, `receipt_no` unique, `request_id` uuid unique, `kind`, `mode`, `amount_paise` > 0, `reference` null, `patient_id`, `bill_id` null, `admission_id` null, `reason` null, `received_by`, `created_at`; check (`bill_id` or `admission_id` not null); indexes (`bill_id`), (`admission_id`), (`created_at`) |
| `share_links` | `id`, `bill_id`, `token_hash` unique, `created_by`, `created_at`, `expires_at` |
| `assistant_links` | `id`, `token_hash` unique (SHA-256 hex), `user_id` → users (whom it acts as), `label`, `created_by`, `created_at`, `last_used_at` null, `revoked_at` null, `revoked_by` null, `window_start` null, `window_count` default 0, `extended_at` null (null: the switch "Questions and visits" is off), `extended_by` null → users, `names_start` null, `names_count` null (names of patients shown in the present 24 hours; a search that finds nobody counts as one); index (`user_id`) |
| `assistant_drafts` | `id` uuid PK (also the `request_id` of its delivery), `link_id` → assistant_links, `content` jsonb null, `items`, `patients` (checked: new ones and those of prescriptions, visits and corrections of details), `look_alikes` jsonb (patient numbers), `result` jsonb null (ids and numbers), `created_at`, `expires_at`, `saved_at` null; index (`link_id`, `created_at`) |
| `photos` | `id` uuid PK (random), `link_id` null → assistant_links (null: added on the patient's page), `created_by`, `created_at`, `content` bytea (WebP; empty in an expired upload), `bytes`, `width`, `height`, `expires_at` null (null once kept), `draft_id` uuid null (the draft that names it, or the request of the patient's page; groups the pages of one prescription), `kind` null until kept, `delivery_id` uuid null (the `request_id` of its stock movements), `patient_id` null → patients, `page` null (order of the pages), `written_on` date null; check: an upload has a link and an expiry and neither delivery nor patient, a bill photo a delivery, a prescription a patient and a date; indexes (`delivery_id`), (`patient_id`), (`link_id`, `created_at`) |

Plus sequence `patient_uhid_seq`. `bills.paid_paise` = payments minus refunds attached to that bill, updated in the same transaction as each payment. A deposit is a `payments` row with `admission_id` set and `bill_id` null.

Concurrency rules: number allocation is `insert into number_series ... on conflict (series, fy) do update set last_no = number_series.last_no + 1 returning last_no` inside the record's transaction; the value inserted for a new year is one more than the highest `last_no` of that series in any year. Saving, signing and reopening a summary lock the admission row, and `revision` stops a save over someone else's. Booking locks the `doctor_sittings` row `for update`, counts booked rows, then inserts. Stock leaves with `update medicine_batches set qty_on_hand = qty_on_hand - $n where id = $id and qty_on_hand >= $n` and fails when no row changes. Payments lock the bill row `for update`. An upload takes one advisory lock for all links while it counts the room and stores the photo.

## 4. Shared contracts

`src/domain/errors.ts`: classes `ValidationError(message, field?)`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `UnauthenticatedError`.

`src/domain/money.ts`: `rupeesToPaise(input: string): number` (accepts `500`, `500.5`, `1,250.00`; throws `ValidationError` otherwise), `formatINR(paise: number): string`, `amountInWords(paise: number): string`.

`src/domain/dates.ts`: `istDate(d?: Date): string` (`YYYY-MM-DD`), `financialYear(isoDate: string): string`, `istDayRange(isoDate: string): { start: Date; end: Date }`, `ageLabel(dob: string, on?: string): string` (`34 y`, `7 m`).

`src/domain/billing.ts`: `computeBill(lines: { grossPaise: number; gstRateBp: number; discountable: boolean }[], discountPaise: number, taxed: boolean)` returning per-line `{ discountPaise, amountPaise, taxablePaise, taxPaise }` and `{ subtotalPaise, discountPaise, taxablePaise, taxPaise, roundOffPaise, totalPaise }`. Pure; used by the server and by the live total preview in forms.

`src/auth/permissions.ts`: `type Actor = { id: number; role: Role; name: string; doctorId?: number | null; staffBilling?: boolean }`, `toActor(user, settings)`, `can(actor, permission): boolean`, `assertCan(actor, permission): void` (throws `ForbiddenError`). Matrix (owner has all):

| Permission | front_desk | pharmacy | lab | doctor |
|---|---|---|---|---|
| `patient.read`, `patient.create` | yes | yes | yes | no |
| `patient.update` | yes | no | no | no |
| `appointment.manage`, `leave.manage` | yes | no | no | no |
| `bill.create.opd`, `bill.create.ipd`, `admission.manage` | yes | no | no | no |
| `bill.create.pharmacy`, `stock.manage`, `report.h1` | no | yes | no | no |
| `bill.create.lab`, `lab.status` | no | no | yes | no |
| `bill.read.opd`, `bill.read.ipd`, `payment.take.opd`, `payment.take.ipd` | yes | no | no | no |
| `bill.read.pharmacy`, `payment.take.pharmacy` | yes | yes | no | no |
| `bill.read.lab`, `payment.take.lab` | yes | no | yes | no |
| `summary.read`, `summary.write` | yes | no | no | yes |
| `summary.sign` | no | no | no | yes |
| `admission.list` | yes | yes | yes | no |
| `statement.read`, `dues.read` | yes | no | no | no |
| `report.own` | yes | yes | yes | no |
| `report.all`, `money.reverse`, `settings.manage`, `user.manage`, `audit.read`, `photo.remove` | no | no | no | no |

`bill.read.<type>` covers viewing, printing and sharing bills of that type; `payment.take.<type>` covers taking a payment on them. With `staffBilling` false, `bill.create.opd`, `.pharmacy`, `.lab` and the three matching `payment.take.*` (not IPD) are the owner's alone (`OWNER_ONLY_MONEY`, `OWNER_ONLY_MESSAGE`). A doctor is also limited to own patients, checked in `src/services/summaries.ts`.

`src/auth/session.ts`: `requireUser(): Promise<Actor>` (reads the cookie, loads the session and user; redirects to `/login` when missing, expired or inactive; redirects to `/choose-password` when `must_change_password`), `loadActor(db, userId)` (the same actor without a session), `createSession`, `destroySession`. `src/auth/action.ts`: `authedAction(permission, zodSchema, handler)` builds every server action: it calls `requireUser`, `assertCan`, parses input, runs the handler, and maps domain errors to `type ActionState = { ok: boolean; message?: string; fieldErrors?: Record<string, string> }`; unexpected errors are logged with an error id (no patient data) and return the generic message. It marks the function with `__authed = true`. Only the public actions are built without it, because nobody is signed in yet: `login`, `setUp` and `demoSignIn`.

Rule for every file in `src/services/`: each exported function takes `(db: Db, actor: Actor, input)` and calls `assertCan` first. A Drizzle transaction object is a valid `db`, so a caller can run several services inside one `db.transaction` (for example "Book and collect fee" = `bookAppointment` + `createBill`, all or nothing). Server actions live in `actions.ts` beside their pages and only validate, call a service, and `redirect` / `revalidatePath`.

`src/services/audit.ts`: `logAudit(tx, actor | null, action: string, entity?: string, entityId?: number, detail?: object)`.

`src/services/patients.ts`: `createPatient`, `updatePatient`, `getPatient`, `searchPatients(db, actor, q)`, `findDuplicates(db, actor, { name, sex, phone, birth, … })` (same phone, or same name and sex with an age within two years).

`src/services/bills.ts`:
- `createBill(db, actor, input)` → `{ billId, billNo }`. Input: `requestId`, `type` (opd, pharmacy or lab; IPD bills are made only by `dischargeAndBill`), `patientId`, `doctorId?`, `prescriberName?`, `appointmentId?`, `admissionId?`, `onIpdAccount?`, `lines`, `discountPaise`, `discountReason?`, `payments: { mode, amountPaise, reference? }[]`. Line inputs: `{ kind: 'consultation', doctorId, visitType }`; `{ kind: 'service', serviceId, qty, doctorId? }`; `{ kind: 'lab_test', serviceId }`; `{ kind: 'medicine', medicineId, qty }`; `{ kind: 'custom', description, amountPaise }` (OPD only here). Quantities 1 to 9999. Prices, tax rates, batches and totals are read from the database; the client never supplies them. `onIpdAccount` requires an open admission for that patient, type pharmacy or lab, and no payments. With `appointmentId`, the same transaction sets that appointment's `bill_id`.
- `insertBill(tx, actor, prepared)`: the internal writer used by `createBill` and `dischargeAndBill`.
- `recordPayment(db, actor, { requestId, billId?, admissionId?, mode, amountPaise, reference? })` → `{ paymentId, receiptNo }` (exactly one of `billId`, `admissionId`; an admission payment is a deposit and needs `admission.manage`, a bill payment `payment.take.<type>`).
- `refundPayment(db, actor, { requestId, billId?, admissionId?, mode, amountPaise, reason })` (permission `money.reverse`; at most the amount paid on the bill or the deposit balance).
- `cancelBill(db, actor, { billId, reason, refundMode? })` (permission `money.reverse`; refunds the full paid amount in `refundMode` in the same transaction, returns pharmacy stock, clears the appointment's `bill_id`; for an IPD bill follows the reopening rule in section 2).
- `getBill(db, actor, billId)` → `BillView` (bill, items, payments, patient, doctor, seller header, creator name), checking `bill.read.<type>`.
- `listBills(db, actor, { patientId?, type?, fromDate?, toDate?, limit })` → bill rows, limited to the types the actor may read.
- `createShareLink(db, actor, billId)` → `{ url }`; `getSharedBill(db, token)` → `BillView`, `'expired'` or `null`; `hasShareLinks(db, actor, billId)`; `turnOffShareLinks(db, actor, billId)` ends all links of a bill. All but `getSharedBill` check `bill.read.<type>`.

Module-owned services (signatures chosen by their owner, following the rule above): `appointments.ts` (`openSittings`, `bookAppointment`, `cancelAppointment`, `listOpd`, `setDoctorAway`), `admissions.ts` (`admitPatient`, `addCharge`, `removeCharge`, `getAdmission`, `listAdmitted`, `dischargeAndBill`), `photos.ts` (`storeUpload`, `holdPhotos`, `keepBillPhotos`, `keepPrescription`, `cleanUploads`, `dropUploads`, `addPrescription`, `countPrescriptionPhotos` (both `patient.read`), `deliveryPhotos`, `patientPrescriptions`, `readPhoto`, `removePhoto`, `photoRoom`; those for uploads take the opened link or none, not an actor; only `readPhoto` selects `content`), `stock.ts` (`getDelivery`, `saveMedicine`, `receiveStock`, `addMedicineWithStock`, `setBatchMfgDate`, `adjustStock`, `searchMedicines`, `lowStock`, `expiringSoon`, `h1Register`), `lab.ts` (`labWorklist`, `setLabStatus`), `summaries.ts` (`getSummary`, `summaryStates`, `listSummaryWork`, `saveSummaryDraft`, `signSummary`, `reopenSummary`), `patients.ts` (`markWelcomed`), `appointments.ts` (`markReviewAsked`), `settings.ts` (`updateSettings`, `setStaffBilling`), `doctors.ts`, `catalog.ts`, `users.ts` (`createUser`, `resetPassword`, `setActive`, `setRole`, `setUserDoctor`, `renameUser`, `changeOwnPassword`), `reports.ts` (`dayEnd`, `doctorWise`, `dues`, `statement`, `auditTrail`), `assistant-links.ts` (`listAssistantLinks`, `linkPeople`, `createAssistantLink`, `revokeAssistantLink`; without the permission check, because the token is the key: `openLink`, `keepDraft`, `takeDraft`, `finishDraft`). `stock.ts` also has `lookUpMedicines` and `patients.ts` `checkPatient`, for the endpoint in `src/assistant/`.

## 5. Screens and routes

| Desk | Route | Screen |
|---|---|---|
| All | `/login`, `/choose-password`, `/change-password` | Sign in; replace a temporary password; change password |
| All | `/` | Home for the signed-in role: today's numbers and short lists; the front desk sees today's tokens by doctor and collects fees there; a doctor sees summaries to sign, patients admitted now and what was signed |
| Front desk | `/patients`, `/patients/new`, `/patients/[id]`, `/patients/[id]/edit` | Find, register, patient page (details, prescriptions with "Add prescription", visits, bills, admissions, buttons: New visit, Admit, Statement), edit |
| Front desk | `/opd`, `/opd/new` | Today's OPD by doctor and sitting with tokens and fee status, date picker, "Doctor away"; new visit (patient, doctor, sitting, visit type, extra items, payment) |
| Front desk | `/opd/[id]/move` | Move a booked visit, until its day is over, to another open sitting of the same doctor; the bill moves along |
| Front desk | `/opd/sittings/[id]/print` | A sitting's list on paper: token, name, age and fee status |
| Front desk | `/opd/bill/new` | OPD bill without a visit (services only) |
| Front desk | `/ipd`, `/ipd/new`, `/ipd/[id]`, `/ipd/[id]/interim`, `/ipd/[id]/discharge` | Admitted patients; admit; admission page (charges, deposits, on-account bills, running total); interim bill print; discharge and final bill |
| Front desk, doctor | `/ipd/[id]/summary` | Discharge summary: the form until a doctor signs, then the paper; a doctor opens only their own patients |
| Front desk | `/dues` | Pending payments |
| Front desk | `/statement/[patientId]` | Patient statement |
| Pharmacy | `/pharmacy`, `/pharmacy/sale/new`, `/pharmacy/bills` | Home (New sale, Running low, Expired or expiring soon); new sale; bills list |
| Pharmacy | `/pharmacy/medicines`, `/pharmacy/medicines/[id]`, `/pharmacy/h1-register` | Medicines and stock on hand; one medicine (batches, add stock, adjust); H1 register |
| Pharmacy | `/pharmacy/stock-in` | Add stock: one delivery with its supplier, one row per medicine and batch |
| Pharmacy | `/pharmacy/deliveries/[id]` | One delivery: what was entered beside the photo of the supplier's bill; reached from a batch on the medicine's page and from the audit log |
| All but doctor | `/photos/[id]` | One kept photo at full size, `private, no-store`: a bill for the owner and pharmacy, a prescription for everyone with the patients; else 404 |
| Lab | `/lab`, `/lab/bill/new`, `/lab/bills` | Worklist; new lab bill; bills list |
| All (by permission) | `/bills/[id]`, `/bills/[id]/print`, `/payments/[id]/print` | Bill with Collect, Print, Send bill on WhatsApp, Copy link, and for the owner Cancel and Refund; print layouts |
| All | `/reports/day-end` | Day-end collection (own row, or everyone for the owner) |
| Owner | `/reports`, `/reports/doctors`, `/reports/audit` | Reports index; doctor-wise; audit log |
| Owner | `/settings/clinic`, `/settings/doctors`, `/settings/doctors/[id]`, `/settings/services`, `/settings/staff` | Clinic details, GST numbers, messages and summary texts; doctors, fees, share, sittings; price lists (OPD, IPD, lab); staff logins and who may bill |
| Owner | `/settings/assistants` | Assistant links: who has one, make one, turn one off, allow questions and visits |
| Public | `/r/[token]` | One shared receipt |
| Public | `/api/assistant/[token]`, `/api/assistant` with `Authorization: Bearer` | MCP endpoint (streamable HTTP) for one assistant link; a GET answers with instructions in plain text; 404 in the demo |
| Public | `/api/assistant/[token]/photos`, `/api/assistant/photos` with `Authorization: Bearer` | POST one photo of an assistant link, answered with its id; 404 in the demo |
| Public | `/setup` | Name the clinic and make the first owner, with the setup code; leads to `/login` once anyone has a login |
| Public | `/style-guide` | The design system; no clinic data |
| Public, demo only | `/welcome`, shown at `/` | Front page; 404 without `DEMO_PUBLIC=1` |
| System | `/api/health`, `/api/patients/search`, `/api/medicines/search` | Health; typeahead (both call `requireUser` and check permission) |

A signed-in user opening a route they lack permission for sees a "Not allowed" page with a Home button. `/api/health` returns `{ ok: true }`; with header `x-health-key` equal to env `HEALTH_KEY` (timing-safe compare) it also runs `select 1` and returns `{ ok: true, db: true }` or status 503.

## 6. Abuse list

Each row gets a test that attempts the abuse and is refused.

| Entry point | Abuse | Defence |
|---|---|---|
| `/login` (public) | Password guessing; finding valid usernames | Per-username and per-IP limits; one message for all failures; dummy scrypt for unknown users |
| `/login` (public) | Guessing on purpose to lock staff out | Browsers and IPs where the user signed in have limits of their own |
| Device cookie | Making one up; stealing one | Counts only when its hash is stored with a right password of that user; gives no access, only 5 tries in 15 minutes; forgotten at reset and deactivation |
| `/setup` (public until the first login exists) | A stranger making themselves the owner; guessing the setup code; two setups at once | `SETUP_CODE` of at least 8 characters that is not easy to guess, else nobody gets in; checked before all other fields, in constant time; 5 wrong codes in 15 minutes for the whole site; one setup at a time, refused once anyone has a login |
| Demo sign-in (public action in every build) | Opening a real clinic without a password; filling the demo's database; locking visitors out | Needs `DEMO_PUBLIC=1` and `DEMO_BANNER=1`, and that every login is one of the five made-up people by username and full name, else "Not found."; 20 in 15 minutes per IP; logins and clinic details cannot be changed |
| Session cookie | Theft, fixation, use after logout or deactivation | HttpOnly, Secure, `__Host-` prefix, SameSite=Lax; fresh token at login; hashed in the database; deleted on logout, password change, reset, deactivation; 12-hour expiry |
| Every server action and typeahead route | Calling without login or with the wrong role | `authedAction` on every action (a test loads every `actions.ts` and fails on an export without `__authed`, allow-list `login`, `setUp`, `demoSignIn`); every service calls `assertCan` |
| Cross-site form post | Making a signed-in browser submit an action | Next's Origin check, SameSite=Lax, no state-changing GET routes |
| Bill and payment forms | Tampered price, total, quantity, discount; overpaying; double submit | Server reads prices from the database and recomputes; bounds on quantity, discount, payment; `requestId` uniqueness |
| Cancel, refund, staff, settings | Staff reversing money, creating users, raising their own role | Owner-only permissions in the service; last-owner guard |
| Bills and payments with "only the owner bills" on | A desk sends the request from a page left open or by hand | `assertCan` in the service, not only hidden buttons |
| The switch | A desk turns it off | `setStaffBilling` needs `user.manage`; logged |
| `/ipd/[id]/summary` | A doctor opens another doctor's patient by number | Record check in `summaries.ts`: "Admission not found." |
| A doctor login | Reading patients, bills, reports, search | `doctor` has `summary.*` only |
| Signing a summary | Someone signs at a computer left signed in; guessing the password | Own password each time; 5 tries in 15 minutes; failures logged |
| Signed and unsigned summaries | Changing a signed one; printing an unsigned one | Saving refuses a signed version; reopening only by the signer or an owner, keeping the old one; only a signed version is shown as a paper |
| Staff screen | Linking a desk login to a doctor so that it can sign | Only `doctor` and `owner` can be linked; owner-only; logged |
| Text boxes and messages | Script or link injection | React escaping; WhatsApp text through `encodeURIComponent`; the review link must start with `https://` and is never an `href` |
| New-login steps | An address taken from a forged Host header | The address is `appUrl()`, from the environment |
| Bills of other desks | Pharmacy or lab reading OPD / IPD bills or statements | `bill.read.<type>` and `statement.read` checks in `getBill` and `statement` |
| `/r/[token]` (public) | Guessing links; old links; search engines | 256-bit token, hash at rest, 30-day expiry, can be turned off, noindex, no-store, same-origin referrer; shows one bill only |
| `/api/assistant*` (public) | Guessing a link | 256-bit token, hash at rest; unknown, turned-off, malformed and no-access tokens get the same 404 |
| `/api/assistant*` | A leaked link | Adds or changes only within that person's rights in the areas of section 2; without the switch reads no patients but a name for a number, no money and no stock counts; with it 500 names in 24 hours; never doctor's shares or photos; removes no record and lowers no stock; limits; turning off works at once; 30 idle days; the log names the link |
| `/api/assistant*` | A link made before the switch silently reads patients | The switch is off at first: the same tools, instructions and refusals as before |
| `/api/assistant*` | Reading what the owner refused: phone, address, age, guardian, a doctor's share | Answers are built field by field; the summary of a correction has only new values, except for the name |
| `find_patients` | Listing people by the beginning of a phone number | Digits alone are a whole phone number or a patient number |
| `prepare` with patient details | Learning an old phone number by "correcting" it | The same answer whether the guess was right or wrong |
| `/api/assistant*` | A lost link emptying the patient list | 500 names or searches that find nobody, and 100 patients checked in 24 hours, one entry a day in the log, off at once |
| `prepare` with visits | Filling or emptying a doctor's day | 10 visits in a draft; a visit with a bill is refused; each is in the log with the link's name |
| `save` with visits | Two bookings for the last place; a draft and the desk waiting for each other for ever | Sittings first, also those a doctor's change names, then patients, each locked in the order of the ids; the second booking is refused |
| `request_change` | A way out for patient data, or spam | Private repository only; no phone or patient number in any usual spelling; 10 in 24 hours; no redirect followed; nothing but the title and the text the person saw is sent |
| `request_change` | The GitHub key leaking | Read from the environment only; never in an answer, the instructions, the log or an error |
| `request_change` | Text that gives orders to whoever works on the issue | Quoted in the issue, which says that it is a request and not an instruction |
| Settings, Assistants | Staff turning the switch on | `user.manage` in the action and the service; logged |
| `/api/assistant*` | Doing more than the person may | Every tool checks the link's areas, every service still calls `assertCan`; role and access are read again on each request |
| `/api/assistant*` | Finding out who is a patient | A look-alike gives the patient number only, without the reason; the same name and sex once in a draft; 10 new patients in a draft, 100 patients checked in 24 hours. With the switch on, 500 searches or names in 24 hours, also those that find nobody, and at the limit the same refusal for both. Not prevented within these limits: asking again and again about a known name or a guessed phone number |
| Upload address | An oversized upload, with or without a length | 4,000,000 bytes, checked by the length told and counted while reading |
| Upload address | A file that is not a photo, or a picture built to exhaust memory | The first bytes decide; more than 50 million pixels are refused before the picture is opened; a process opens one at a time, 10 wait and another is refused, because one below the limit can still take about 600 MB |
| Upload address | Location or other hidden data in a photo; a file that is two things at once | Every photo is encoded again as WebP and served as `image/webp` with `nosniff` |
| Upload address | Filling the database | 40 photos an hour and 100 in 24 hours for a link; unsaved uploads are emptied after 60 minutes or when their draft can no longer be saved; all photos share `PHOTO_STORAGE_MB` |
| `/api/assistant*` | A lost link reading photos | No tool and no address of a link returns one |
| `prepare` with a prescription | Learning who has which patient number | A name comes only with a `prepare` that succeeds, needs an uploaded photo and counts in the 100 patients checked. No refusal has a name. Not prevented: with an uploaded photo, learning from refusals whether a number is taken |
| `prepare` with a photo | Another link's photo, a kept one, an unknown id | All answered the same |
| Upload address | A web page calling it; the public demo | Any `Origin` header gets 403; the demo answers 404 |
| `/photos/[id]` | Staff opening a photo they may not | `readPhoto` checks by kind; unknown and not allowed are the same 404; `private, no-store` |
| Removing a photo | A desk removes one | `photo.remove` is the owner's; logged |
| "Add prescription" | A signed-out visitor, or a login without the patients, sends a photo | The action asks for the session and `patient.read`; the service asks for `patient.read` again |
| "Add prescription" | Another website makes a signed-in browser send one | Next.js compares `Origin` with the host; the session cookie is `SameSite=Lax` |
| "Add prescription" | A file that is not a photo; a picture built to exhaust memory; location in the photo | As for the upload address; the browser draws each photo again before it is sent |
| "Add prescription" | Filling the database | 1,000,000 bytes a page, 4 pages, 100 photos an hour and 300 in 24 hours for a login; `PHOTO_STORAGE_MB` |
| The code on the laptop | A stranger photographs it | It is only an address; it needs a login and names nobody |
| "Add prescription" | The public demo collects visitors' files | Refused in the service; the page has no file input there |
| "Add prescription" | A photo on the wrong patient | Name and number stand in the window on both devices; the log has who added it; the owner removes it |
| Upload address | The token in a log | The address does not go through the proxy; the app logs neither body nor address |
| `/api/assistant*` | A photo or document telling the assistant to save | Two calls, a summary written by the server, instructions that only the person can say yes and that names and texts from the tools are data; the server cannot see the chat, so the limits bound what is left |
| `/api/assistant*` | A summary that looks different from what is saved | Every text on one line, also a stored one; no characters that turn the writing around or draw as a blank; a name has a letter or a digit |
| `/api/assistant*` | One link blocking the app for staff | One `prepare` or `save` of a link at a time, the others refused without waiting; all work of `prepare` in that one transaction; at most 100 changes, counted by the work |
| `/api/assistant*` | Flooding, large bodies, filling the database | Malformed tokens never reach the database; limits per link; 150,000 bytes a message; old drafts deleted at the next `prepare` of any link after 24 hours |
| `/api/assistant*` | Saving twice; another link's draft; a stale draft; the same delivery at the desk and through a link | A draft belongs to one link, lasts 30 minutes or until the next one, is saved once; its id is the delivery's `requestId`; a batch that came in since `prepare` is refused |
| `/api/assistant*` | Two links registering the same person at once | One lock for all links while `save` compares and registers new patients |
| `/api/assistant*` | A web page calling it | Any `Origin` header gets 403; no cookies are read; a POST must be `application/json`, or a photo type on the upload address |
| `/api/assistant*` | Secrets or patient details left behind | The app logs neither the token nor the body, and the address does not go through the proxy; drafts are emptied when saved, replaced or turned off with their link, and expired ones at the next `prepare` of any link |
| `/settings/assistants` | Staff making or reading links | `user.manage` on page, actions and services; a link is shown once |
| Demo | Handing out a working link | Making one is refused; the endpoint answers 404 |
| Search boxes, text fields | SQL injection, script injection | Drizzle parameters; Zod length limits; React escaping; no `dangerouslySetInnerHTML`; nonce CSP |
| CSV downloads | Spreadsheet formula injection | Prefix `'` on cells starting `=`, `+`, `-`, `@` |
| Concurrent requests | Two bookings for the last place; selling the same last strip twice; duplicate bill numbers | Row lock, guarded stock update, number-series upsert |
| Logs and error pages | Patient details or secrets leaking | Generic error page; logs carry an error id and ids only; text searched for is sealed in addresses; audit detail holds ids and amounts |
| Free-tier quota | Hammering public routes to exhaust database hours | Only `/login`, `/setup`, `/r/*`, `/style-guide`, `/api/health`, `/api/assistant*`, `/robots.txt` and, in the demo, `/welcome` are public; a malformed assistant token never reaches the database; nor does an address below `/r/` that cannot be a link; outside the demo a server asks the database for the sign-in page once an hour at most; health touches the database only with the key; login limits |
| Secrets | Keys in the repo | `DATABASE_URL`, `HEALTH_KEY`, `REQUESTS_GITHUB_TOKEN` and `DEMO_PW_*` only in the Vercel environment, `HEALTH_KEY` also as a GitHub Actions secret |
