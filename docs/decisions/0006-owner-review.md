# 0006. What a clinic owner's review asked for

Date: 2026-12-27. Status: accepted.

## Context

A clinic owner used the app and asked for changes. Money should be the owner's alone if he wants it so. Medicines need batch, manufacturing date and MRP in view. A patient leaving after a stay needs a summary that a doctor has signed. Papers of a stay should use a quarter of an A4 sheet. A new login should be easy to pass on. Patients should be welcomed and asked for a review. Bill numbers should not start again each April.

## Decision

- **A switch, "only the owner bills".** In Settings, Staff, off at first. With it on, OPD, pharmacy and lab bills and payments are the owner's; IPD stays with the front desk. Looking at bills (`bill.read.*`) and taking money (`payment.take.*`) are separate permissions, and the lock lives in `can` and `assertCan` only. The column has a default, so old code running during a release is safe.
- **A doctor role.** A doctor's login is linked to one doctor and sees only that doctor's admitted patients and their summaries. An owner can be linked too and then signs. A doctor taken off the list loses the summaries at once. Removing a login's access frees its doctor for another login, so a login that gets its access back has none until the owner chooses one.
- **Signed with the own password.** The front desk or a doctor writes the summary; only a linked login signs, typing its password again. Only a signed version is a paper. A signed one is never changed: a correction is a new version that is signed again. The patient's name, sex and date of birth, the doctor of the stay and the clinic's details are stored with the signature, because each of them can be edited later.
- **One route for the summary.** `/ipd/[id]/summary` is the form until it is signed, then the paper.
- **Batches show what is printed on them.** The manufacturing date is stored (empty for older stock), and "Add medicine" takes the first stock.
- **Quarter papers for a stay.** Receipts, refunds, interim and final bills of a stay are 105 × 148.5 mm, with a named `@page` on the body. The summary is A4.
- **The login steps** are shown once, with the sign-in address from the environment.
- **Messages open WhatsApp.** The server only records that the message was opened and returns a `wa.me` address.
- **Numbers go on.** A new financial year changes the year in the number and keeps the count, for all six series.

## How each new part fails

- **Lock:** the setting is read with the user on every request. If that read fails the request fails; there is no fallback to "allowed". Buttons are hidden and the service refuses, both from the same `can`.
- **Signing:** a wrong password, too many tries or a database error leaves the summary unsigned and unchanged; nothing is half signed.
- **Summary saved by two people:** the second save is refused and the typed text stays in the boxes.
- **WhatsApp buttons:** the server sends nothing. If the address cannot be made, the tab opened for it closes and the reason shows. Without WhatsApp, `wa.me` shows its own page.
- **Numbers:** one row lock per series and year, and a bill that fails gives its number back. A bill of 31 March and one of 1 April saved at the very same moment can get the same count; the full numbers differ.
- **Add medicine with first stock:** both or neither.
- **Paper:** a browser that ignores the page size prints the 93 mm column at the top left of its sheet.

No new library or service was added.

## Rejected

- **A lock built into the code instead of a setting:** other clinics and the demo would lose staff billing.
- **Payments left on `bill.read.*`:** looking and taking money could not be separated.
- **A drawn or uploaded signature instead of the password:** it proves nothing about who signed.
- **A second print route for the summary:** one route with two faces is enough.
- **Numbers without the year:** the year is how the clinic's accountant reads them.
- **One row for each medicine in the list, with the batch to sell next:** shorter, but batch, expiry and MRP of the rest of the shelf are a click away ([picture](../design/0006-medicines-ab.png)).
- **The signature at the left of the summary:** at the right it stands apart from the text ([picture](../design/0006-summary-ab.png)).

## Consequences

- A new way to make a bill or take money must call `assertCan` with `bill.create.<type>` or `payment.take.<type>`, or the lock does not reach it.
- A doctor needs to be on the doctor list before the login can be made.
- Older batches have no manufacturing date until someone types it.
