# Assumptions to confirm

This lists what the app assumes. None of it is legal or tax advice. Every item is **to confirm** by the person named. Legal references come from the research notes in [research/IndiaRulesResearch.md](research/IndiaRulesResearch.md) and have not been checked by a professional.

## GST (to confirm: accountant)

- No GST number is set at the start, so no bill shows tax until the owner enters one in Settings. Whether the clinic or pharmacy must register: to confirm.
- Prices typed include any tax.
- Consultations and "Other item" lines carry no GST. OPD, IPD and lab services use the rate on the price list (0% unless changed). The research says these healthcare services are exempt: to confirm.
- Room rent: the research says a non-ICU room above Rs 5,000 a day is taxed at 5%. The app does not apply this by itself; the rate must be set on the price list, and GST shows only with a clinic GST number.
- Each medicine has its own rate (5% unless changed). Check every medicine's rate and HSN code.
- Medicines for admitted patients are untaxed by default (a box in Settings): to confirm.
- Bill headings ("Tax Invoice", "Bill of Supply", "Invoice-cum-Bill of Supply", "Cash Memo", "Bill cum Receipt") and what must be printed on each: to confirm.

## Cash limit

To confirm: accountant.

- The app refuses cash that would bring one patient's cash to Rs 2,00,000 or more: today, on one bill, or on one admission (deposits and final bill together). UPI, card and bank are not limited by the app.
- Cash refunded no longer counts against the bill or admission it was refunded on. A refund of cash taken on an earlier day does not make room for more cash today.
- The count is per patient record. A patient registered twice, or one payer paying for several patients, is not caught.
- Whether this is the correct limit and section of law, and whether refunded cash may be left out of the count, are both to confirm.

## Follow-up visits (to confirm: clinic)

- A visit is a follow-up if it falls within the doctor's follow-up days (7 unless changed, last day included) after the patient's latest booked new visit with the same doctor. Staff can change the choice; a follow-up booked outside these days is in the audit log, where the owner can ask about it.
- The follow-up fee is set per doctor (free unless changed).
- A bill for a new visit prints the follow-up fee and last date.
- A visit cannot be moved once its day is over. A patient who paid and did not come gets a new visit; the owner refunds the old bill, or the desk gives a discount with a reason.

## Doctor share (to confirm: clinic and accountant)

- Each doctor has a percentage (0 unless changed), applied to the amount of each bill line carrying that doctor, after discount.
- The share is fixed when the bill is made. For IPD charges that is at discharge.
- The report counts bills by the date made, whether or not they are paid, and leaves out cancelled bills.
- The app does not pay doctors or deduct any tax from their share.

## Bill numbering (to confirm: accountant)

- Separate series for OPD, IPD, pharmacy and lab bills and for receipts, at most 16 characters. Each 1 April the year in the number changes and the count goes on. See [data model](data-model.md#numbering-rules).
- Two bills saved at the very same moment on 31 March and 1 April can get the same count under different year labels; the full numbers still differ.
- A new database starts each series at 1. If the clinic already issued bills this financial year from another system or bill book, ask how to avoid a clash.

## Schedule H1 register (to confirm: pharmacist)

- A medicine is in the register only if it is marked Schedule H1. Mark each one correctly.
- A sale needs a prescriber: a clinic doctor, or the typed name and address of another one. The app cannot tell whether the address was left out.
- The pharmacy can change the mark itself. The register follows the mark on the day of the sale, and every change of it is in the audit log.
- The register shows date, bill, patient and patient ID, prescriber, medicine, batch and quantity; cancelled sales stay in it. A doctor of the clinic is marked "at this clinic", whose address is printed at the top. Whether it needs more (for example the patient's address, or a written register) and how long to keep it: to confirm.

## Record keeping (to confirm: accountant and clinic)

- Bills and payments are not deleted by the app. There is no automatic clean-up of old records, and no deletion of patient records.
- A bill keeps its amounts but not the patient's name: printed again, it shows the name, age and sex the patient has now. The audit log says who changed which of them and when, not what they were.
- How long to keep bills, patient records and the H1 register: to confirm.
- Backups depend on the database provider's plan; the app makes none.
- Patient privacy duties under India's DPDP Act (the research dates them from 13 May 2027): to confirm. The app does not record who viewed a record.

## Other (to confirm: clinic)

- Rupees, India time.
- A "slot" is one OPD sitting with a patient limit. Tokens go in booking order; there are no clock-time appointments.
- Whoever makes a bill may give a discount, with a reason. Refunds, including unused deposits, need the owner.
- A doctor's login shows only the patients admitted under that doctor, and their discharge summaries.
- A doctor signs a discharge summary by typing their own password. Whether that is enough as a signature, and what the summary must contain: to confirm.
- Welcome and review messages are only prepared; a person sends each one in WhatsApp. Whether patients must agree to such messages, and whether asking for reviews is allowed for a clinic: to confirm.
- Phone number is optional. Patient IDs look like `PT-000001`.
- Receipts and bills print on A4 or A5, except those of a stay (receipts, interim and final bill), which print on a quarter of an A4 sheet cut before printing. The discharge summary prints on A4.
- Receipt links work for 30 days, unless a desk turns them off; until then anyone holding a link can see that bill. A sign-in lasts 12 hours.
- Lab: only the sample and report status is tracked, not results.
