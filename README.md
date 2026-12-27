<p align="center">
  <img src="docs/images/mark.png" width="56" alt="">
</p>

<h1 align="center">YACMS</h1>

<p align="center">
  <b>Yet Another Clinic Management System.</b> Clinic software your front desk can use on day one.<br>
  Patients, OPD tokens, admissions, bills, pharmacy stock and lab work for a small Indian clinic,<br>
  on a phone, tablet or computer. Free and open source.
</p>

<p align="center">
  <a href="https://github.com/itsvedantkumar/yacms/releases"><img src="https://img.shields.io/github/v/release/itsvedantkumar/yacms?label=version" alt="Newest version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/itsvedantkumar/yacms?label=licence" alt="MIT licence"></a>
</p>

<table align="center">
  <tr>
    <td align="center" width="33%"><b><a href="https://yacms.vercel.app">Try the demo</a></b><br>No sign-up, made-up patients</td>
    <td align="center" width="33%"><b><a href="#put-it-online">Put it online</a></b><br>Your clinic's own site, from the browser</td>
    <td align="center" width="33%"><b><a href="#build-on-it">Build on it</a></b><br>Run it, change it, or hand it to a coding agent</td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/banner.png" width="880" alt="The OPD screen on a computer with a fee about to be collected, and the owner's home screen on a phone">
</p>

## What each desk gets

Everyone has a login of their own and sees only what their job needs.

### Front desk

Patients with their own ID, doctors' OPD sittings with tokens, admissions (IPD), receipts to print or send on WhatsApp, pending payments, one statement per patient.

<a href="docs/images/opd-visit.png"><img src="docs/images/opd-visit.png" width="720" alt="Booking a visit: the patient, the doctor and the sitting at the left, the token and the fee to collect at the right"></a>

### Pharmacy

Stock by batch and expiry, sales by strip or tablet, low-stock and expiry alerts, Schedule H1 register.

<a href="docs/images/pharmacy.png"><img src="docs/images/pharmacy.png" width="720" alt="The pharmacy's alerts: medicines running low, and batches that have expired or expire soon"></a>

### Lab

Bills, and which samples and reports are waiting.

<a href="docs/images/lab.png"><img src="docs/images/lab.png" width="720" alt="The lab's list of bills that wait for a sample or a report, the oldest first"></a>

### Owner

Day-end collection with a cash count, each doctor's share, price lists, staff logins, and a log of every cancellation and refund.

<a href="docs/images/owner.png"><img src="docs/images/owner.png" width="720" alt="The owner's home screen: money collected today, pending payments, visits, and a chart of the last seven days"></a>

It leaves out doctor notes and prescriptions, typed lab results, insurance, ABHA and offline use.

## Put it online

You do all of it in the web browser. There is nothing to install.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fitsvedantkumar%2Fyacms&project-name=my-clinic&repository-name=my-clinic&env=SETUP_CODE&envDescription=Make+up+a+setup+code+of+at+least+8+characters.+Your+new+site+asks+for+it+once%2C+so+nobody+else+can+claim+it.&envLink=https%3A%2F%2Fyacms.vercel.app%2F%23put-it-online&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D&demo-title=YACMS&demo-description=Patients%2C+OPD+tokens%2C+admissions%2C+bills%2C+pharmacy+stock+and+lab+work+for+a+small+Indian+clinic%2C+on+a+phone%2C+tablet+or+computer.&demo-url=https%3A%2F%2Fyacms.vercel.app&demo-image=https%3A%2F%2Fraw.githubusercontent.com%2Fitsvedantkumar%2Fyacms%2Fmain%2Fdocs%2Fimages%2Fopd-visit.png)

1. **Sign up.** Press **[Put it online](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fitsvedantkumar%2Fyacms&project-name=my-clinic&repository-name=my-clinic&env=SETUP_CODE&envDescription=Make+up+a+setup+code+of+at+least+8+characters.+Your+new+site+asks+for+it+once%2C+so+nobody+else+can+claim+it.&envLink=https%3A%2F%2Fyacms.vercel.app%2F%23put-it-online&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D&demo-title=YACMS&demo-description=Patients%2C+OPD+tokens%2C+admissions%2C+bills%2C+pharmacy+stock+and+lab+work+for+a+small+Indian+clinic%2C+on+a+phone%2C+tablet+or+computer.&demo-url=https%3A%2F%2Fyacms.vercel.app&demo-image=https%3A%2F%2Fraw.githubusercontent.com%2Fitsvedantkumar%2Fyacms%2Fmain%2Fdocs%2Fimages%2Fopd-visit.png)**. Vercel, the company that will run your site, asks you to continue with GitHub; make a free account there if you have none. GitHub keeps your copy of the app.
2. **Name it and make up a code.** Type a name such as `my-clinic`, choose Singapore for the database, and switch off its "Auth", which the app does not use. Then make up a setup code of at least 8 characters and write it down. Press **Deploy** and wait until Vercel says that your site is ready.
3. **Open your site.** Your new address opens on the setup page. Type the code, name your clinic and choose your password. Then you are signed in as the owner.

<details>
<summary><b>The setup page says "Add a setup code first"</b></summary>

The code is missing, shorter than 8 characters or easy to guess, such as `12345678`.

1. On Vercel, open your project and choose **Environment Variables**.
2. Add one with the name `SETUP_CODE`. As its value, make up a code of at least 8 characters that is not easy to guess. Press **Save**.
3. Under **Deployments**, open the menu of the newest one and press **Redeploy**. When it is ready, load the setup page again.

</details>

After five wrong codes, everyone has to wait 15 minutes before trying again. Once the clinic is set up, the setup page is closed and you may delete `SETUP_CODE`.

### Before real use

- **Paid plans.** Vercel's free plan is for personal or non-commercial use only. Check your database plan too.
- **Backups.** The app makes none. Set them up and test a restore.
- **Region.** The app and database are meant to be in Singapore. The database's region cannot be changed later.
- **Rules.** Ask your accountant and pharmacist to confirm [what the app assumes](docs/assumptions.md).

Follow [going live](docs/going-live.md). Nothing here is legal or tax advice, and the software comes without any warranty.

## Build on it

You need Node 24.

```sh
npm ci
cp .env.example .env.local   # then type a setup code of 8 or more characters after SETUP_CODE=
npm run dev
```

Open http://localhost:3000. It asks for the setup code, then for your clinic's name and your password. There is no database to install: without `DATABASE_URL` the data is kept in `.data/pglite`.

**With a coding agent.** [AGENTS.md](AGENTS.md) tells Claude Code, Codex, Cursor and others how this project works, so you can ask in plain words:

> Set up a clinic for me on this computer. It is called Sunrise Clinic.

> Add a field to the patient form: blood group.

**Made with** Next.js, React, TypeScript, Tailwind CSS, Drizzle and Postgres (Neon on Vercel, PGlite on your computer), tested with Vitest and Playwright.

[Developing](docs/developing.md) has the tests, the settings and how to follow later versions. [CONTRIBUTING.md](CONTRIBUTING.md) says how to send a change.

## How it is checked

- **Before every release** the build runs the type check, the lint rules and all unit and database tests. If one fails, that build is not released.
- **In the browser,** tests open every screen in Chromium at laptop width and in WebKit, the engine of the iPhone, at phone width. An accessibility scan goes over each one.
- **Who may see what:** a test opens every page as every role.
- **Security:** a review on 25 December 2026 found nothing critical or high. What it left open is in [SECURITY.md](SECURITY.md).
- **Not checked:** a real printer, a real iPhone with its keyboard open, many staff at once.

## Documents

- [Developing](docs/developing.md)
- [Going live](docs/going-live.md)
- [Assumptions to confirm](docs/assumptions.md)
- [Screens and who may open them](docs/screens.md)
- [Data model, money and numbering rules](docs/data-model.md)
- [How to add to it](docs/build-order.md)
- [The rules it keeps](docs/spec.md) and [decisions](docs/decisions)

## Contributing

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). A security problem goes through [SECURITY.md](SECURITY.md), never an issue.

## Licence

[MIT](LICENSE). Made by [vk](https://github.com/itsvedantkumar).
