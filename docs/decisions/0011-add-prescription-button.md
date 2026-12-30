# 0011. "Add prescription" on the patient's page

Date: 2026-12-30. Status: accepted. Replaces one point of [0009](0009-photos-voice-and-video.md): no upload button on the website.

## Context

A photo of a prescription reached a patient only through an assistant link. The desk needs it without an assistant. At a clinic the patient is open on a laptop, and the camera is on a phone.

## Decision

- **The layout.** On 2026-12-30 the owner chose layout B of three: "Prescriptions" is the first part of the history, always there, with the button at the right of its heading.

  ![Layout B: the button beside the heading "Prescriptions", which comes first](../design/photos/add-prescription-b.png)

- **A square code for the phone.** The laptop shows the patient's address as a code. The phone reads it, opens the same patient and takes the photo; the laptop then shows it by itself. A photo on the computer can be chosen too.

  ![The steps: the code on the laptop, then the phone after the code and after the photo](../design/photos/add-prescription-steps.png)

- **The phone has to be signed in.** The code is only an address, holds no name and gives no right.
- **Everyone who may open the patient may add.** The same right as for the assistant links. Only the owner removes a photo.
- **Made small in the browser, sent at once.** A phone photo has 3 to 12 MB and Vercel takes 4.5 MB a request. Up to four pages, each at most 1,000,000 bytes, go in one request, so nothing waits half saved and the database stays as it is.

## Rejected

- **Layouts [A](../design/photos/add-prescription-a.png) and [C](../design/photos/add-prescription-c.png).**
- **A code that works without a login:** a way in for strangers.
- **Upload first, save later, as the links do:** needs a changed rule in the database and leaves photos nobody saved.
- **A file store:** as in 0009.

## Consequences

- The room for photos (`PHOTO_STORAGE_MB`) fills faster than with the assistant alone.
- A laptop that shows the code asks the server every 4 seconds, for at most 10 minutes.
- The bill of a supplier still comes through an assistant link only.
