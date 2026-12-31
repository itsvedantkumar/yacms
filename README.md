# YACMS

Free, open-source software for a small Indian clinic: OPD tokens, admissions, bills, pharmacy stock and lab work.

**[Try the demo](https://yacms.vercel.app)**: made-up patients, and one button to sign in as each role.

![Booking a visit: the patient, the doctor and the sitting at the left, the token and the fee to collect at the right](docs/images/opd-visit.png)

The [front desk, doctors, pharmacy, lab and owner](docs/what-each-desk-gets.md) each have their own login and see only what their job needs, on a phone, tablet or computer.

**AI assistants** can connect over MCP. The owner gives a staff member a private link, and their assistant adds stock, doctors, prices and new patients from a photo, a voice note or a video. It is told to ask before it saves, and never touches bills or payments. Where the owner allows it with a switch, a link also answers questions such as the day's collection or what is running low, books, moves and cancels visits, marks doctors away, corrects patient details and passes on requests for the app. See [assistant links](docs/assistant-link.md).

**It leaves out** typed notes and prescriptions of OPD visits, typed lab results, insurance, ABHA and offline use.

## Run it on your computer

You need Node 24. There is no database to install.

```sh
git clone https://github.com/itsvedantkumar/yacms.git
cd yacms
npm ci
echo "SETUP_CODE=make-up-your-own" > .env.local
npm run dev
```

Open http://localhost:3000, type the setup code, and name your clinic.

## Put it online

[Deploy it on Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fitsvedantkumar%2Fyacms&project-name=my-clinic&repository-name=my-clinic&env=SETUP_CODE&envDescription=Make+up+a+setup+code+of+at+least+8+characters.+Your+new+site+asks+for+it+once%2C+so+nobody+else+can+claim+it.&envLink=https%3A%2F%2Fyacms.vercel.app%2F%23put-it-online&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D&demo-title=YACMS&demo-description=Patients%2C+OPD+tokens%2C+admissions%2C+bills%2C+pharmacy+stock+and+lab+work+for+a+small+Indian+clinic%2C+on+a+phone%2C+tablet+or+computer.&demo-url=https%3A%2F%2Fyacms.vercel.app&demo-image=https%3A%2F%2Fraw.githubusercontent.com%2Fitsvedantkumar%2Fyacms%2Fmain%2Fdocs%2Fimages%2Fopd-visit.png) from the browser, without commands. [Put it online](docs/put-it-online.md) explains the three steps and which plans cost money.

The app makes no backups. Set them up and follow [going live](docs/going-live.md) before the first real patient.

## Documents

- [Screens and who may open them](docs/screens.md)
- [What it assumes](docs/assumptions.md) about tax and pharmacy rules, to confirm with your accountant and pharmacist
- [Developing](docs/developing.md): tests, settings and later versions
- [How it is checked](docs/how-it-is-checked.md)
- [AGENTS.md](AGENTS.md): the guide for coding agents
- [Contributing](CONTRIBUTING.md) and [security](SECURITY.md)

## Licence

[MIT](LICENSE), without any warranty. Nothing here is legal or tax advice.

YACMS stands for Yet Another Clinic Management System.
