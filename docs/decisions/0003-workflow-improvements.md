# 0003: What we took from the leading clinic systems

Decided on 2026-12-23 after comparing the daily jobs with leading open-source and paid clinic systems. These add to section 2 of the spec.

1. **Day-end: payment list and cash count.** The day-end report lists every payment and refund it adds up, and has a "Cash counted" box that shows short or over. The count is not saved.
2. **Change to return.** For cash, an optional "Cash given by patient" box shows "Give back ₹X". It is not saved.
3. **Old balance.** Picking a patient at the front desk shows what they still owe, with a link to pay.
4. **Move a visit.** Until its day is over, a booking can move to another open sitting of the same doctor. It keeps its bill and gets the next token there; the old token is not reused. "Doctor away" lists the patients already booked, with phone numbers.
5. **Correct the payment mode.** The owner can correct the mode of a payment on the day it was taken (India time), with a reason and an audit entry. The amount never changes, and a correction to cash obeys the cash limit. This is the one exception to "a payment is undone by a refund": a wrong mode is not a refund, and booking it as one would distort the day-end report.
6. **Possible duplicates without a phone.** Registering someone with the same name and sex and an age within two years of an existing patient asks "Already registered? Pick one".
7. **Receive stock on one screen.** One supplier, one row per medicine; pack size and MRP are filled in from its last batch.
8. **Packs beside units.** A sale line shows "= 2 packs of 10" and has a "+1 pack" button.
9. **Repeat yesterday's charges.** On the admission page, a ticked list of the last day's charges can be added again in one go.
10. **Days beside quantities.** The discharge page shows days admitted beside each charge's quantity.
11. **Follow-up terms on the receipt.** An OPD bill with a new consultation prints the follow-up fee and its last date.
12. **Print a sitting's list.** Token, name, age and fee status, for calling patients without a screen.

Not copied: separate draft, issue and settle steps for a bill; marking an unpaid bill as settled; editing or deleting saved bills; check-in and check-out clicks for each patient; staff choosing the batch; dose entry at the counter; long compulsory registration forms; bed boards.
