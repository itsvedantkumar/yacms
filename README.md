<p align="center">
  <img src="docs/images/mark.png" width="56" alt="">
</p>

<h1 align="center">YACMS</h1>

<p align="center">
  <b>Yet Another Clinic Management System.</b> Clinic software your front desk can use on day one.
</p>

<p align="center">
  Patients, OPD tokens, admissions, bills, pharmacy stock and lab work for a small Indian clinic, on a phone, tablet or computer. Free and open source.
</p>

<p align="center">
  <a href="https://github.com/itsvedantkumar/yacms/releases"><img src="https://img.shields.io/github/v/release/itsvedantkumar/yacms?label=version" alt="Newest version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/itsvedantkumar/yacms?label=licence" alt="MIT licence"></a>
</p>

<p align="center">
  <b><a href="https://yacms.vercel.app">Try the demo</a></b> &emsp;
  <b><a href="#put-it-online">Put it online</a></b> &emsp;
  <b><a href="#build-on-it">Build on it</a></b>
</p>

<p align="center">
  <img src="docs/images/banner.png" width="880" alt="The OPD screen on a computer with a fee about to be collected, and the owner's home screen on a phone">
</p>

## Tell it by photo, voice note or video

Connect the AI assistant you already message, and send it the change instead of typing it into the app: a photo of a supplier's bill, a voice note with the new prices, a video of the doctor's board. It shows what it understood and saves after your yes.

<a href="docs/images/assistant.png"><img src="docs/images/assistant.png" alt="A chat: a photo of a supplier's bill is sent, the assistant lists the three medicines it read and asks whether to save, then a voice note changes two prices. Beside it the app on a phone, with the photo of the bill above what was entered"></a>

<sub>The messages are from a try with Instinct and made-up data, shortened.</sub>

- **What it adds:** medicines and stock, doctors and their timings, price lists, new patients. A whole bill or price list goes in one message.
- **What the app keeps:** the photo of a supplier's bill with its delivery, and the photo of a prescription on the patient's page. No voice note or video is kept.
- **What it cannot do:** bills, payments, staff or settings.
- **Which assistants:** any that can add an MCP link or call a web address. On 30 December 2026 we tried Instinct over iMessage with made-up data: from a photo of a bill, a voice note and a video it got every medicine, batch and price right, and it asked before each save. The voice was a computer's. The app runs no AI, so how well a voice note or a video is understood depends on your assistant.

**Connect one:** in the app, **Settings → Assistants → Add a link**, copy the message and send it to your assistant. Then send a photo. [How it works and its limits](docs/assistant-link.md)

## What each desk gets

Everyone has a login of their own and sees only what their job needs.

### Front desk

Patients with their own ID, doctors' OPD sittings with tokens, admissions (IPD), receipts to print or send on WhatsApp (those of a stay on a quarter of an A4 sheet), pending payments, one statement per patient. A welcome message and a request for a Google review are prepared for WhatsApp; a person sends them.

<a href="docs/images/opd-visit.png"><img src="docs/images/opd-visit.png" alt="Booking a visit: the patient, the doctor and the sitting at the left, the token and the fee to collect at the right"></a>

### Doctor

The patients admitted under this doctor and nobody else's, and their discharge summaries. The front desk can prepare one; only a doctor signs it, and nothing prints before that.

<a href="docs/images/doctor.png"><img src="docs/images/doctor.png" alt="A discharge summary that waits for the doctor's signature"></a>

### Pharmacy

Stock by batch with manufacturing date, expiry and MRP, sales by strip or tablet, low-stock and expiry alerts, Schedule H1 register.

<a href="docs/images/pharmacy.png"><img src="docs/images/pharmacy.png" alt="The pharmacy's alerts: medicines running low, and batches that have expired or expire soon"></a>

### Lab

Bills, and which samples and reports are waiting.

<a href="docs/images/lab.png"><img src="docs/images/lab.png" alt="The lab's list of bills that wait for a sample or a report, the oldest first"></a>

### Owner

The day in numbers, day-end collection with a cash count, each doctor's share, price lists, staff logins, and a log of every bill, payment, cancellation and refund. One switch, and only the owner makes bills and takes payments in OPD, pharmacy and lab.

<a href="docs/images/owner.png"><img src="docs/images/owner.png" alt="The owner's home screen: money collected today, pending payments, visits, and a chart of the last seven days"></a>

### What it leaves out

Typed notes and prescriptions of OPD visits (a photo of a prescription can be kept), typed lab results, insurance, ABHA and offline use.

## Put it online

You do all of it in the web browser. There is nothing to install. The app is free; Vercel's free plan is for personal or non-commercial use only, so a working clinic needs a paid one.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fitsvedantkumar%2Fyacms&project-name=my-clinic&repository-name=my-clinic&env=SETUP_CODE&envDescription=Make+up+a+setup+code+of+at+least+8+characters.+Your+new+site+asks+for+it+once%2C+so+nobody+else+can+claim+it.&envLink=https%3A%2F%2Fyacms.vercel.app%2F%23put-it-online&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D&demo-title=YACMS&demo-description=Patients%2C+OPD+tokens%2C+admissions%2C+bills%2C+pharmacy+stock+and+lab+work+for+a+small+Indian+clinic%2C+on+a+phone%2C+tablet+or+computer.&demo-url=https%3A%2F%2Fyacms.vercel.app&demo-image=https%3A%2F%2Fraw.githubusercontent.com%2Fitsvedantkumar%2Fyacms%2Fmain%2Fdocs%2Fimages%2Fopd-visit.png)

1. **Sign up.** Press the black **Deploy** button above. Vercel, the company that will run your site, asks you to continue with GitHub; make a free account there if you have none. GitHub keeps your copy of the app.
2. **Name it and make up a code.** Type a name such as `my-clinic`, choose Singapore for the database (its region cannot be changed later), and switch off its "Auth", which the app does not use. Then make up a setup code of at least 8 characters and write it down. Press Vercel's own **Deploy** button and wait until it says that your site is ready.
3. **Open your site.** Your new address opens on the setup page. Type the code, the clinic's name, your name and a password. Then you are signed in as the owner, the setup page is closed, and you may delete `SETUP_CODE`.

<details>
<summary><b>Trouble with the setup code</b></summary>

After five wrong codes, everyone has to wait up to 15 minutes before trying again.

"Add a setup code first" means that the code is missing, shorter than 8 characters or easy to guess, such as `12345678`:

1. On Vercel, open your project and choose **Environment Variables**.
2. Add one with the name `SETUP_CODE`. As its value, make up a code of at least 8 characters that is not easy to guess. Press **Save**.
3. Under **Deployments**, open the menu of the newest one and press **Redeploy**. When it is ready, load the setup page again.

</details>

### Before real use

- **Paid plans.** For the hosting, and check your database plan too.
- **Backups.** The app makes none. Set them up and test a restore.
- **Rules.** Ask your accountant and pharmacist to confirm [what the app assumes](docs/assumptions.md).

Follow [going live](docs/going-live.md). Nothing here is legal or tax advice, and the software comes without any warranty.

## Build on it

You need Node 24.

```sh
npm ci
cp .env.example .env.local
```

Open `.env.local` and type a setup code of 8 or more characters after `SETUP_CODE=`. Then start it:

```sh
npm run dev
```

Open http://localhost:3000. It asks for the setup code, then for your clinic's name and your password. There is no database to install: without `DATABASE_URL` the data is kept in `.data/pglite`.

**With a coding agent.** [AGENTS.md](AGENTS.md) tells Claude Code, Codex, Cursor and others how this project works, so you can ask in plain words:

> Set up a clinic for me on this computer. It is called Sunrise Clinic.

> Add a field to the patient form: blood group.

We tried both on 28 December 2026, without helping. Claude Code and Codex each set up the clinic and added the field with its tests. Still, check what an agent hands you with `npm run check`.

**Made with** Next.js, React, TypeScript, Tailwind CSS, Drizzle and Postgres (Neon on Vercel, PGlite on your computer), tested with Vitest and Playwright.

## How it is checked

- **Every release.** The build runs the type check, the lint rules and all unit and database tests. If one fails, that build is not released.
- **In the browser.** Tests open every screen of a running clinic in Chromium at laptop width and in WebKit, the engine of the iPhone, at phone width. An accessibility scan goes over each one.
- **Who may see what.** A test opens every page that needs a permission as every role.
- **Security.** A review on 25 December 2026, of the app as it was then, found nothing critical or high. What it left open is in [SECURITY.md](SECURITY.md).
- **Not checked.** A real printer, a real iPhone with its keyboard open, many staff at once.

## Documents

For a clinic:

- [Going live](docs/going-live.md): what to do before the first real patient
- [Assumptions to confirm](docs/assumptions.md): with your accountant and pharmacist
- [Screens and who may open them](docs/screens.md)
- [Assistant links](docs/assistant-link.md)

For developers:

- [Developing](docs/developing.md): tests, settings, and following later versions
- [How to add to it](docs/build-order.md): the order to work in
- [Data model, money and numbering rules](docs/data-model.md)
- [The rules it keeps](docs/spec.md)
- [Decisions](docs/decisions): why it is built this way

## Contributing

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). A security problem goes through [SECURITY.md](SECURITY.md), never an issue.

## Licence

[MIT](LICENSE). Made by [vk](https://github.com/itsvedantkumar).
