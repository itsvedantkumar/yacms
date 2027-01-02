# Data model

The source is `src/db/schema.ts`; migrations are in `drizzle/`. Money columns are whole paise (100 paise = 1 rupee) and end in `_paise`.

## Tables

| Table                 | What it holds                                                                                                                                                                                                                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clinic_settings`     | One row: clinic and pharmacy details, GST numbers, licence number, patient ID letters, receipt footer, whether staff may bill, review link, message and summary texts                                                                                                                              |
| `users`               | Staff logins: username, name, role, the doctor it signs for, password hash, active or not                                                                                                                                                                                                          |
| `sessions`            | Signed-in browsers (only a hash of the cookie is stored)                                                                                                                                                                                                                                           |
| `login_attempts`      | Sign-in tries, used to lock out repeated wrong passwords; `device_hash` tells browsers apart (hash only)                                                                                                                                                                                           |
| `audit_log`           | Who did what: sign-ins, staff and settings changes, cancellations, refunds, stock corrections and similar; `assistant_link_id` names the link it was saved through                                                                                                                                 |
| `doctors`             | Name, speciality, fees, follow-up days, share percentage                                                                                                                                                                                                                                           |
| `doctor_sittings`     | Weekly OPD sessions: weekday, times, patient limit                                                                                                                                                                                                                                                 |
| `doctor_leaves`       | Dates a doctor is away                                                                                                                                                                                                                                                                             |
| `patients`            | Patient ID, name, sex, date of birth (possibly estimated from age), phone, address, guardian, when welcomed                                                                                                                                                                                        |
| `appointments`        | A booked visit: sitting, date, token number, new or follow-up, its bill, when a review was asked, the assistant link that booked or moved it                                                                                                                                                       |
| `number_series`       | Last number used for each series in each financial year                                                                                                                                                                                                                                            |
| `services`            | Price list for OPD, IPD and lab                                                                                                                                                                                                                                                                    |
| `medicines`           | Medicine name, HSN code, GST rate, Schedule H1 flag, reorder level                                                                                                                                                                                                                                 |
| `medicine_batches`    | Batch number, manufacturing date (may be empty), expiry, pack size, pack MRP, units in stock, supplier                                                                                                                                                                                             |
| `stock_movements`     | Every change in stock: received, sold, returned by cancellation, corrected                                                                                                                                                                                                                         |
| `admissions`          | An IPD stay: patient, doctor, room, attendant, admitted or discharged, final bill                                                                                                                                                                                                                  |
| `admission_charges`   | Charges added during a stay; a removed charge stays, with who and why                                                                                                                                                                                                                              |
| `payout_heads`        | What a payout split can name, such as the surgeon, and whether it picks a doctor; a removed one stays                                                                                                                                                                                              |
| `payout_split_rows`   | How the money of a stay is shared out, for the screens only: head, doctor, amount, who saved it and when                                                                                                                                                                                           |
| `discharge_summaries` | A stay's summary, one row per version: its text, discharge type, vitals and medicines, who signed, and the patient, doctor and clinic as they were then                                                                                                                                            |
| `bills`               | One bill: number, type, patient, totals, amount paid, issued or cancelled                                                                                                                                                                                                                          |
| `bill_items`          | Bill lines, with price, discount, tax, batch and doctor share as they were then, and when a line was added later                                                                                                                                                                                   |
| `payments`            | Money in (`payment`) and out (`refund`), by cash, UPI, card or bank                                                                                                                                                                                                                                |
| `share_links`         | Public receipt links (hash only) and when they expire                                                                                                                                                                                                                                              |
| `assistant_links`     | Private links for AI assistants: hash of the token, whom each acts as, name, last use, turned off or not, whether it may answer questions and change visits (since when, set by whom), and how many names of patients it showed in the present 24 hours, a search that found nobody counted as one |
| `assistant_drafts`    | Changes checked by an assistant and waiting to be saved, then the ids and numbers of what was saved                                                                                                                                                                                                |
| `photos`              | Photos as WebP: a supplier's bill with its delivery, a prescription of a patient (through an assistant link or from the patient's page), or an upload of a link not yet saved                                                                                                                      |

## How they relate

```mermaid
erDiagram
  users ||--o{ sessions : has
  users |o--o{ audit_log : did
  doctors |o--o| users : "signs as"
  admissions ||--o{ discharge_summaries : "summed up in"
  users |o--o{ discharge_summaries : signs
  doctors ||--o{ doctor_sittings : holds
  doctors ||--o{ doctor_leaves : takes
  doctor_sittings ||--o{ appointments : fills
  doctors ||--o{ appointments : sees
  patients ||--o{ appointments : books
  patients ||--o{ admissions : stays
  patients ||--o{ bills : gets
  patients ||--o{ payments : makes
  doctors ||--o{ admissions : admits
  admissions ||--o{ admission_charges : has
  services |o--o{ admission_charges : prices
  admissions ||--o{ payout_split_rows : "shared out in"
  payout_heads ||--o{ payout_split_rows : names
  doctors |o--o{ payout_split_rows : "paid by"
  appointments |o--o{ bills : "billed by"
  admissions |o--o{ bills : "account and final bill"
  bills ||--o{ bill_items : lists
  bills |o--o{ bills : "settled in"
  services |o--o{ bill_items : prices
  medicines ||--o{ medicine_batches : "stocked as"
  medicines |o--o{ bill_items : "sold as"
  medicine_batches |o--o{ bill_items : "sold from"
  medicine_batches ||--o{ stock_movements : moves
  bills |o--o{ stock_movements : causes
  bills |o--o{ payments : "paid by"
  admissions |o--o{ payments : "deposits"
  bills ||--o{ share_links : "shared by"
  users ||--o{ assistant_links : "acted for by"
  assistant_links ||--o{ assistant_drafts : holds
  assistant_links |o--o{ audit_log : "saved through"
  assistant_links |o--o{ photos : sends
  assistant_links |o--o{ appointments : "booked through"
  patients |o--o{ photos : "prescribed to"
```

A bill photo names its delivery by the request id that its rows in `stock_movements` share (not drawn).

`login_attempts`, `number_series` and `clinic_settings` stand alone. Most tables also record which user created the row (not drawn). A login without access has no doctor, so the doctor can get another login; while a doctor is off the list, the link stays but gives the login nothing.

## Money rules

- A typed price is what the patient pays: any tax is inside it.
- Medicines are priced from the batch: quantity x pack MRP / units per pack. Batches are sold earliest expiry first; expired batches are not sold.
- One discount per bill, with a reason, shared across the lines in proportion to their price. A line that carries an IPD-account bill into the final bill is not discounted.
- GST is shown only when the seller (clinic or pharmacy) has a GST number in Settings. It is taken out of the discounted price, not added. Medicines on an IPD account are untaxed while the "No GST on medicines for admitted patients" box is ticked.
- The bill total is rounded to the nearest rupee; the difference is stored as round off.
- A bill's amount paid is payments minus refunds. A payment cannot exceed the balance.
- A deposit is a payment against an admission with no bill. At discharge it moves to the final bill.
- Nothing is deleted from bills or payments. Only the owner can cancel a bill or refund money, with a reason. The owner can also correct a payment's mode on the day it was taken.
- Cancelling a pharmacy bill returns its stock. Cancelling an IPD final bill reopens the admission and turns its payments back into deposits.
- Cash limit: see [assumptions](assumptions.md#cash-limit).
- Each bill, payment, discharge, stock-in and stock correction form carries an ID, so sending the same form twice does not save it twice.
- When the owner turns on "only the owner bills" in Settings, other logins cannot make OPD, pharmacy or lab bills or take payments on them. IPD money is not affected.

## Numbering rules

| Number     | Format             | Used for             |
| ---------- | ------------------ | -------------------- |
| Patient ID | `PT-000001`        | Patients             |
| Bill       | `OPD/26-27/000001` | OPD bills            |
| Bill       | `IPD/26-27/000001` | IPD final bills      |
| Bill       | `PH/26-27/000001`  | Pharmacy bills       |
| Bill       | `LAB/26-27/000001` | Lab bills            |
| Receipt    | `RCP/26-27/000001` | Payments and refunds |
| Admission  | `ADM/26-27/000001` | Admissions           |
| OPD token  | 1, 2, 3 ...        | Per sitting and date |

- Bill, receipt and admission numbers go on from year to year; only the year in them changes each 1 April (financial year, India time): after `OPD/26-27/000089` comes `OPD/27-28/000090`. They are taken in the same database transaction as the record, so a failed save leaves no gap. A cancelled bill keeps its number.
- Patient IDs come from a database sequence, which can skip a number after a failed save. The letters come from Settings.
- A cancelled token is not reused.
