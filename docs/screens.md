# Screens

The owner may open everything; the "who" column lists the other roles that may, and "owner" means no other role. Permissions are in `src/auth/permissions.ts`. A signed-out visitor is sent to `/login`; a login with a temporary password is sent to `/choose-password` and can open nothing else.

Bills by type: front desk may open all four types, pharmacy only pharmacy bills, lab only lab bills. A doctor opens no bill.

Where the owner has set "only the owner bills" (Settings, Staff), front desk, pharmacy and lab have no "Collect", "Bill without a visit", "New sale" or "New lab bill" for OPD, pharmacy and lab; they still see and print bills. IPD stays as it is.

## Menu and search

The menu lists what the login may open, in this order and in four groups: Clinic, Departments, Money, Setup. Beside "Pending payments" is the number of those bills. It ends with "Change password" and "Sign out". Below 1024 px it opens from the "Menu" button.

One entry is marked: the section of the screen. A bill, its paper and its receipts mark the department of the bill, a deposit marks IPD, and a statement marks Patients. "Not allowed" and a bill that does not exist mark nothing. The first screen of OPD, IPD, Pharmacy and Lab has the name of its entry.

A doctor's menu has Home only, and there is no search.

| Menu entry       | Owner              | Front desk         | Pharmacy           | Lab                |
| ---------------- | ------------------ | ------------------ | ------------------ | ------------------ |
| Home             | `/`                | `/`                | `/`                | `/`                |
| Patients         | `/patients`        | `/patients`        | `/patients`        | `/patients`        |
| OPD              | `/opd`             | `/opd`             |                    |                    |
| IPD              | `/ipd`             | `/ipd`             | `/ipd`             | `/ipd`             |
| Pharmacy         | `/pharmacy`        | `/pharmacy/bills`  | `/pharmacy`        |                    |
| Lab              | `/lab`             | `/lab/bills`       |                    | `/lab`             |
| Pending payments | `/dues`            | `/dues`            |                    |                    |
| Reports          | `/reports`         |                    |                    |                    |
| My collection    |                    | `/reports/day-end` | `/reports/day-end` | `/reports/day-end` |
| Settings         | `/settings/clinic` |                    |                    |                    |

The bar at the top has "Find a patient" and who is signed in. The search lists patients while someone types, with what each owes for those who may see it (owner and front desk), and ends with "Register" for the name typed. Below 1024 px the search has a row of its own, and who is signed in stands in the menu.

The title is the first line of the page, with its back arrow, status and second line, and the buttons of that screen at the right:

| Screen                             | Buttons                                 |
| ---------------------------------- | --------------------------------------- |
| Home of the front desk             | Register, New visit                     |
| Patients                           | New visit, Register                     |
| OPD                                | Bill without a visit, New visit         |
| Home of the pharmacy, and its tabs | Add stock, New sale                     |
| Home of the lab, and its tabs      | New lab bill                            |
| Home of the owner                  | Day-end collection, Register, New visit |

At most one is blue: the one in the page itself, if there is one, else the last of these. Alt+N opens the main job of the desk from every screen: New visit (owner and front desk), New sale (pharmacy), New lab bill (lab). Where only the owner bills, that is "Add stock" for the pharmacy and nothing for the lab.

## Home

Home starts with a greeting and the day, then a row of numbers that link to their lists, then lists.

| Role       | Numbers                                                                 | Lists                                                                                               | Beside them                                     |
| ---------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Owner      | Collected today, Fees not collected, OPD visits today, Admitted now     | Getting started (only while there is no doctor), Money collected in the last 14 days, Doctors today | Where today's money came from, Pending payments |
| Front desk | OPD visits today, Fees not collected, You collected today, Admitted now | Today's tokens by doctor, with "Collect"; the doctor and "Fee not collected" can be chosen          | Doctors today, Pending payments                 |
| Pharmacy   | Medicines running low, Expired or expiring, You collected today         | Running low                                                                                         | Expired or expiring soon                        |
| Lab        | Samples to take, Reports to finish, You collected today                 | Waiting now                                                                                         |                                                 |
| Doctor     | none                                                                    | To sign, Also admitted (own patients; each opens the summary)                                       | Signed, in the last 30 days                     |

"Fees not collected" is the money of today's visits that has not come in: fees without a bill and what is left on their bills. "Pending payments" on Home are bills of earlier days. "Collected today" is compared with the same weekday last week, up to the same time of day.

An owner who also signs for a doctor gets "Summaries to sign" on Home when a draft waits. A doctor with no patients sees "No patients admitted under you". A stay in "To sign" is not in "Also admitted" again; with nothing to sign, that list is called "Admitted now". On a summary the menu of a doctor marks Home.

## Collect

Every fee and every balance is taken in one window, opened by "Collect" in a row (Home, OPD, Pending payments) or "Collect ₹600" on a pane, a patient or a bill. It has the name, the amount, the mode (Cash first) and one button. "Discount, part payment or change" opens the rest in the same window. A message then says what was collected and has "Print bill". "Add item" on the pane of a visit with a bill opens the same window to put more on that bill, until 7 days after the visit.

## Lists with a pane

On OPD (`/opd?visit=`) and Pending payments (`/dues?bill=`) a chosen row opens in a pane beside the list. Where there is no room for both, the pane takes the place of the list.

A bill looks the same in both panes and on its own page (`/bills/[id]`): the patient, the bill number with its status, Total, Paid, Balance due, the next step in blue ("Collect", else "Print"), then "Print", "Send bill on WhatsApp" and "Copy link", and last what is rarely needed or takes something away. In the panes the bill number opens the bill.

- **OPD:** above the list are the date with "Show", "Back to today" (on another day), the doctors of that day and, from today on, "Mark doctor away" (or "Undo, doctor is here"). A sitting with a booked visit has "Print list". The pane shows the patient, the fee with "Collect" or the bill with "Add item", "Move visit" and cancelling.
- **Pending payments:** bills with a balance, oldest first, with "Download CSV". The pane shows the bill and takes the payment.

## Tabs

| Section  | Tabs                                                          | On                                                                              |
| -------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Pharmacy | Alerts, Medicines, Bills, H1 register                         | `/pharmacy`, medicines, one medicine, one delivery, pharmacy bills, H1 register |
| Lab      | Samples and reports, Lab bills                                | `/lab`, `/lab/bills`                                                            |
| Settings | Clinic, Doctors, Price lists, Payout heads, Staff, Assistants | every settings screen                                                           |

The front desk gets no Pharmacy or Lab tabs, as it sees only the bills.

## Every signed-in user

| Route                  | Who may open it                    | Its one job                                                                                     |
| ---------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `/`                    | any signed-in user                 | The day's numbers and lists (see Home)                                                          |
| `/not-allowed`         | any signed-in user                 | Say that this login may not open a screen                                                       |
| `/change-password`     | any signed-in user                 | Change your own password                                                                        |
| `/ipd/[id]/summary`    | front desk, doctor (own patients)  | Discharge summary: the form until signed, then the A4 paper (`?version=` an earlier signed one) |
| `/bills/[id]`          | by bill type (below)               | One bill: pay, print, share; owner cancels or refunds                                           |
| `/bills/[id]/print`    | by bill type (below)               | Printable bill                                                                                  |
| `/payments/[id]/print` | by bill type; deposits: front desk | Printable receipt or refund voucher                                                             |
| `/reports/day-end`     | all roles but doctor               | "Day-end collection" ("My collection" for others, their own only); Print, Download CSV          |

A record that does not exist shows "Not found" inside the app, with what is missing ("Bill not found") and a button to Home.

## Photos

A kept photo is shown small (on a delivery as wide as its column) and opens at full size in a new tab. Where there are more pages, each says which it is. A supplier's bill is for the owner and pharmacy, on `/pharmacy/deliveries/[id]`, which the batch on the medicine's page links to. Without a photo that screen says "No photo of the bill". Prescriptions come first in the history on the patient's page for all but doctor, by the date written on them, with who added each and "Show all prescriptions" for older ones. Only the owner has "Remove", and is asked first.

"Add prescription" beside that heading opens a window for 1 to 4 photos and the date. On a laptop it shows a square code: a phone's camera reads it, the phone opens the same patient ready to take the photo (after signing in, if needed), and the laptop shows the photo by itself. A photo on the computer can be chosen too. On a phone it has "Take photo" and "Choose a photo". It is the only screen that takes a photo; the bill of a delivery comes through an [assistant link](assistant-link.md).

## Assistant links

The table on `/settings/assistants` has "Can do" (all the link can do now) and "Questions and visits": for a working link a tick box "Allowed". A tick changes it only after a question: "Allow" turns it on, "Stop it" turns it off. "Add a link" has the same choice as a box that is not ticked: "Also answers questions and changes visits", or "Also answers questions" for a person who cannot change visits.

In the OPD list a visit booked or moved through a link says "Booked or moved by an assistant" below the patient's name, unless it is cancelled.

## Patients

| Route                 | Who may open it | Its one job                                                                                                                                                                                                                                                                    |
| --------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/patients`           | all but doctor  | Newest patients, or all that the search found                                                                                                                                                                                                                                  |
| `/patients/new`       | all but doctor  | Register a patient                                                                                                                                                                                                                                                             |
| `/patients/[id]`      | all but doctor  | Balance, prescription photos with "Add prescription", the rest of the history (owner and front desk also see the payout split of a stay), details; New visit, Admit or Open IPD stay, New sale, New lab bill, Statement, by role; "Send welcome on WhatsApp" for a new patient |
| `/patients/[id]/edit` | front desk      | Correct patient details                                                                                                                                                                                                                                                        |

## Front desk

| Route                      | Who may open it           | Its one job                                                                                                                                                                      |
| -------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/opd`                     | front desk                | OPD by day: doctors, tokens, fees; a visit in the pane                                                                                                                           |
| `/opd/new`                 | front desk                | Book a visit and collect the fee ("Book visit" only, where only the owner bills); the booked screen offers the welcome message                                                   |
| `/opd/bill/new`            | front desk                | Bill OPD services without a visit                                                                                                                                                |
| `/opd/[id]/move`           | front desk                | Move a visit to another sitting of the same doctor                                                                                                                               |
| `/opd/sittings/[id]/print` | front desk                | Printable token list of a sitting                                                                                                                                                |
| `/ipd`                     | front desk, pharmacy, lab | Admitted patients; front desk also sees "To pay" and "Deposit left", each only if someone has an amount there, a "Summary" column, recent discharges and "Admit patient"         |
| `/ipd/new`                 | front desk                | Admit a patient                                                                                                                                                                  |
| `/ipd/[id]`                | front desk                | One stay: charges, account bills, payments; "To pay so far" or "Deposit left", "Discharge" beside; under the money the "Payout split", never printed; a "Discharge summary" card |
| `/ipd/[id]/interim`        | front desk                | Printable running bill                                                                                                                                                           |
| `/ipd/[id]/discharge`      | front desk                | Discharge and make the final bill                                                                                                                                                |
| `/dues`                    | front desk                | Bills with a balance; payment in the pane                                                                                                                                        |
| `/statement/[patientId]`   | front desk                | Everything one patient was billed and paid                                                                                                                                       |

## Pharmacy

| Route                       | Who may open it      | Its one job                                                                              |
| --------------------------- | -------------------- | ---------------------------------------------------------------------------------------- |
| `/pharmacy`                 | pharmacy             | "Running low" and "Expired or expiring soon"; "Add stock", and "New sale" for the owner  |
| `/pharmacy/sale/new`        | pharmacy             | Sell medicines                                                                           |
| `/pharmacy/stock-in`        | pharmacy             | "Add stock": enter a delivery                                                            |
| `/pharmacy/bills`           | front desk, pharmacy | Find pharmacy bills; "New sale" for the owner                                            |
| `/pharmacy/medicines`       | pharmacy             | One row per batch in stock; "Add medicine" (with its first stock), "Add stock"           |
| `/pharmacy/medicines/[id]`  | pharmacy             | One medicine: batches, manufacturing dates and corrections; "Edit medicine", "Add stock" |
| `/pharmacy/deliveries/[id]` | pharmacy             | One delivery: the photo of the supplier's bill beside what was entered                   |
| `/pharmacy/h1-register`     | pharmacy             | Schedule H1 sales                                                                        |

## Lab

| Route           | Who may open it | Its one job                                               |
| --------------- | --------------- | --------------------------------------------------------- |
| `/lab`          | lab             | Samples and reports waiting; "New lab bill" for the owner |
| `/lab/bill/new` | lab             | Make a lab bill                                           |
| `/lab/bills`    | front desk, lab | Find lab bills; "New lab bill" for the owner              |

## Owner only

| Route                    | Who may open it | Its one job                                                                                                                       |
| ------------------------ | --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `/reports`               | owner           | Hub: Day-end collection, Doctors' share, Audit log                                                                                |
| `/reports/doctors`       | owner           | "Doctors' share" of all billed work, paid or not; Print, Download CSV                                                             |
| `/reports/audit`         | owner           | Log of sensitive actions                                                                                                          |
| `/settings/clinic`       | owner           | Panels: Clinic, Pharmacy, Receipts and patient IDs, Messages to patients, Discharge summary                                       |
| `/settings/doctors`      | owner           | Doctors; "Add doctor"                                                                                                             |
| `/settings/doctors/[id]` | owner           | One doctor's sittings, fees and share; at the end "Remove doctor"                                                                 |
| `/settings/services`     | owner           | Price lists: OPD, IPD, Lab tests                                                                                                  |
| `/settings/payout-heads` | owner           | What a payout split can name; add, change, remove, put back                                                                       |
| `/settings/staff`        | owner           | "Bills and payments" panel (who may bill); staff logins; "Add staff"; a new login shows the steps to pass on                      |
| `/settings/assistants`   | owner           | Assistant links: who has one, make one, turn one off, allow questions and visits; how many photos are kept and the room they take |

## Outside the menu

| Route              | Who may open it                                                   | Its one job                                                                           |
| ------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `/login`           | anyone                                                            | Sign in; in the public demo also one button for each role                             |
| `/choose-password` | only a login with a temporary password                            | Replace it, before anything else                                                      |
| `/setup`           | anyone, until the first login exists; saving needs the setup code | Name the clinic and make the owner's login                                            |
| `/welcome`         | anyone, only in the public demo (404 elsewhere)                   | Say what the app is; the public demo shows it at `/` to signed-out visitors           |
| `/r/[token]`       | anyone with the link, for 30 days                                 | Show one shared bill                                                                  |
| `/style-guide`     | anyone                                                            | Show the design system                                                                |
| `/robots.txt`      | anyone                                                            | Tell search engines not to index; the public demo lets them index the front page only |

## Addresses used by the app (not screens)

| Route                           | Who may open it                                 | Its one job                                                              |
| ------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------ |
| `/api/health`                   | anyone; database check needs `HEALTH_KEY`       | Say the app is up                                                        |
| `/api/patients/search`          | all but doctor                                  | Patient search as you type                                               |
| `/api/medicines/search`         | pharmacy                                        | Medicine search for a sale                                               |
| `/api/medicines/for-delivery`   | pharmacy                                        | Medicine search for stock-in                                             |
| `/api/assistant/[token]`        | anyone with the link                            | An assistant adds data through it ([assistant links](assistant-link.md)) |
| `/api/assistant`                | anyone with a token, in `Authorization: Bearer` | The same, with the token in a header                                     |
| `/api/assistant/[token]/photos` | anyone with the link                            | An assistant uploads one photo                                           |
| `/api/assistant/photos`         | anyone with a token, in `Authorization: Bearer` | The same, with the token in a header                                     |
| `/photos/[id]`                  | by kind of photo (below)                        | One kept photo at full size                                              |
| `/reports/day-end/csv`          | all but doctor (others get only their own)      | Download day-end                                                         |
| `/reports/doctors/csv`          | owner                                           | Download doctors' share                                                  |
| `/reports/dues/csv`             | front desk                                      | Download pending payments                                                |
