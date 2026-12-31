# 0013. Assistant links that answer questions, book visits and pass on requests

Date: 2026-12-31. Status: accepted. Replaces one point of [0007](0007-assistant-link.md): no tick boxes per link.

## Context

An assistant link could only add. Staff also ask their assistant how the day went, what is running low, or to book someone, from a phone and away from the desk. Whatever an assistant reads also reaches the company behind it. The clinic pays for no AI and no further service.

## Decision

The owner decided on 2026-12-31:

- **One switch per link, off at first.** It is set in Settings, Assistants. A link that exists keeps working as it did, and reads nothing new, until the owner turns it on.
- **Questions.** The day's collection by mode and by staff member, pending payments, stock left, running low and expiring, sittings and free places. Not what a doctor earned, nor a doctor's share.
- **Of a patient** the name, the patient number, the visits and what they owe. Never the phone number, address, age, guardian or anything medical.
- **Changes after a yes in the chat.** Book a visit; move or cancel one without a bill; a doctor away or back; correct patient details. Not lowering stock.
- **Booked at once, and marked.** The visit is in the OPD list with "Booked or moved by an assistant". The desk collects the fee.
- **Never bills, payments, refunds or staff logins.**
- **Requests for the app** become GitHub issues in a private repository.

What follows from it:

- **The person's rights still bound it.** The switch only opens what the person may do in the app.
- **Limits.** 500 names shown in 24 hours, a search that finds nobody counted as one, 10 visits in a draft, 10 requests in 24 hours for each link.
- **Old values are not told.** The summary of a correction has only the new phone number or address, or a link could be used to find out the old one.

## Rejected

- **Turning it on for the links there are:** patients' names would reach a company without anyone deciding it.
- **A tick box for each area:** eight choices for the owner; the person's rights already sort them.
- **Bookings that wait for the desk to confirm:** a place would be promised and not held.
- **Taking payments through an assistant:** the money is counted at the desk.
- **Requests by e-mail or in the clinic's database:** one needs a mail service, the other a screen that somebody has to watch.

## Consequences

- With the switch on, names and dues reach the company behind the assistant. The owner has to turn off training on the chats there; the app cannot check it.
- A lost link with the switch on gives away up to 500 names in 24 hours until it is turned off, or lets someone try as many names and phone numbers.
- `appointments` says which visits came through a link. `book`, `away` and `back` are in the log only when done through one.
- The key for GitHub is one more secret, for one repository and issues only. Without it nothing else changes.
- An assistant that keeps the tool list for an hour has to read the link again after the switch is turned.

See [assistant links](../assistant-link.md).
