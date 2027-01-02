# 0016. Items on a visit's bill after the fee is paid

Date: 2027-01-02. Status: accepted.

## Context

The fee of an OPD visit is normally collected at booking. A dressing, an injection or another minor procedure comes after the doctor has seen the patient, when the bill is made already. Until now it needed a second bill, so the patient left with two receipts for one visit.

## Decision

- **The same receipt.** The bill keeps its number and its date. The new lines stand under the fee, the total grows, and what is not collected shows as the balance due.
- **Whoever may bill may add items:** the owner and the front desk, and the owner alone while "only the owner bills" is on. No new permission and no screen for doctors.
- **Until 7 days after the day of the visit.** After that, a bill without a visit.
- **The price list as before:** its prices are fixed. Anything else is an "Other item" with a typed text and amount.
- **Typed items are the clinic's alone.** No doctor gets a share of them, as before.
- **The button says "Add item"** and is in the pane of the visit only.
- **In the day-end report** the value of a bill counts on the day the bill was made, also for items added later. Money counts on the day it is taken. No report changes.

## How each part fails

- **The discount** stays on the lines it was given on. Items added later are at full price.
- **The round off** is worked out again for the whole bill, so it can go up or down by less than a rupee.
- **GST:** on a bill with GST, a service that carries GST is refused, because it would change the tax of an invoice that may belong to an earlier month. Other items are added. A clinic without a GST number is not affected.
- **The day-end report of an earlier day** can show a higher value of bills after items were added, and so can a doctor's share in the doctor-wise report, when the item is a service marked as a doctor's fee. The audit log says who added items to which bill, when and for how much.
- **A bill link sent to the patient** shows the bill as it is now, so also the items added after it was sent. "Turn off links" ends it, as before.
- **A form sent again** adds nothing. The message then says that the bill shows what was collected, and not how much.

## Rejected

- **A second receipt, printed together with the first:** two numbers and two totals for one visit.
- **A screen for doctors to enter procedures:** the desk bills.
- **Only on the day of the visit:** a dressing is often done a few days later.
- **A price from the price list that can be typed over:** an "Other item" does that, and the price list stays reliable.
- **Counting added items on the day they were added:** the value of one bill would be spread over several days, and every report would have to add up lines instead of bills.
- **Working out the discount again over all lines:** it would change what was agreed for lines that are paid.
