# 0017. The payout split of a stay's bill

Date: 2027-01-02. Status: accepted.

## Context

After an operation the money of the stay is shared out: so much for the surgeon, the anaesthetist, rented instruments, and the rest is the clinic's. The owner wants this beside the bill of the stay, entered once by the staff, changed only by him, and never on a paper a patient gets.

## Decision

The owner answered seven questions on 2027-01-02:

- **Who.** "Admin" is the owner's login. Owner and front desk see the split. Doctor logins see nothing of it, nor do pharmacy and lab.
- **Of what.** The whole bill of the stay, not one charge of it.
- **When.** The desk enters it at any time, before or after discharge.
- **The heads are a list** the owner keeps in Settings, each with a tick "Pick a doctor". It starts with Surgeon (picks a doctor), Anaesthetist and Instrument rental.
- **Where it shows.** The stay's page, the final bill's page and the patient's page.
- **Reports stay as they are.**
- **A bill that gets smaller** than its split is flagged and the owner corrects the split. It never holds up removing a charge or the discharge.

The split lives in two tables of its own, `payout_heads` and `payout_split_rows`, which no paper reads. What is left for the clinic is worked out each time, so it follows the bill.

## Rejected

- **A split of one charge:** the owner thinks of the whole bill.
- **Free labels:** the same head would be written in five ways.
- **Refusing a change that makes the rows exceed the bill:** a patient could not go home because of a matter inside the clinic.
- **A payout report, or counting the rows in the doctor-wise report:** the owner wants the reports as they are.
- **A doctor login seeing its own rows:** the split is between the owner and the desk.
- **Columns on `admission_charges` or `bill_items`:** the papers read those, and one careless line would print them.
- **A row of its own for each split, above its rows:** who saved it and when is on the rows already.

## Consequences

- Every save and removal is one transaction under the lock of the admission, so two first saves cannot both win.
- The migration only adds, so the code before it runs beside it.
- The migration fills the list of heads, so the copy that fills the demo carries the heads too; otherwise the nightly reset would leave it without any.
