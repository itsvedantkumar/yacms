# 0009. Voice notes, video, and the photos the app keeps

Date: 2026-12-30. Status: accepted.

## Context

Staff may rather say or show a change than type it: a photo, a voice note or a video to their own assistant. Two papers are worth keeping with the records: a supplier's bill, to compare with what was entered, and a prescription, to see what a patient was given before. Postgres is still the only store, on a free tier.

## Decision

- **Voice notes and video are a way to say the change.** The assistant hears or watches them. The app never receives them.
- **Two kinds of photo, no other file.** The bill with its delivery, the prescription on the patient's page. They are kept in Postgres as WebP, at most 1800 pixels a side.
- **Upload first, then `prepare`.** The photo goes to the link's upload address, which answers an id. `prepare` names the id, `save` keeps it.
- **A name for a number.** A prescription names a patient by number, and the summary tells the name, so that the person sees it is the right one.
- **A fixed room.** All photos share `PHOTO_STORAGE_MB`. When it is full new photos are refused. Nothing kept is removed by itself; the owner removes a photo.
- **The layouts.** On 2026-12-30 the owner chose layout A of both sets drawn in [docs/design/photos](../design/photos): the bill beside the entries, and the prescriptions as a list in the patient's history.

## Rejected

- **A file store such as Vercel Blob:** a second store, a key to set up, and not in the tests' database.
- **Keeping voice notes and video:** only the change is needed.
- **PDFs:** a photo or a picture of the page does.
- **Downloading from an address the assistant gives:** the server would fetch addresses a stranger chooses.
- **The photo as base64 inside `prepare`:** large messages that the assistant has to write out.
- **An upload button on the website:** photos come through the assistant only. Replaced for prescriptions by [0011](0011-add-prescription-button.md); a supplier's bill still comes through the assistant only.

## Consequences

- A full dump of the database grows with the photos.
- A lost link learns patients' names by number, within 100 a day.
- A photo is kept only when the assistant can send a file to a web address. Without that the changes are saved alone.
- How well a voice note or a video is understood depends on the assistant.

See [assistant links](../assistant-link.md).
