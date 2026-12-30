# Put it online

You do all of it in the web browser. There is nothing to install. The app is free; Vercel's free plan is for personal or non-commercial use only, so a working clinic needs a paid one.

1. **Sign up.** Open the **Deploy** link under "Put it online" on [the front page](../README.md#put-it-online). Vercel, the company that will run your site, asks you to continue with GitHub; make a free account there if you have none. GitHub keeps your copy of the app.
2. **Name it and make up a code.** Type a name such as `my-clinic`, choose Singapore for the database (its region cannot be changed later), and switch off its "Auth", which the app does not use. Then make up a setup code of at least 8 characters and write it down. Press Vercel's own **Deploy** button and wait until it says that your site is ready.
3. **Open your site.** Your new address opens on the setup page. Type the code, the clinic's name, your name and a password. Then you are signed in as the owner, the setup page is closed, and you may delete `SETUP_CODE`.

## Trouble with the setup code

After five wrong codes, everyone has to wait up to 15 minutes before trying again.

"Add a setup code first" means that the code is missing, shorter than 8 characters or easy to guess, such as `12345678`:

1. On Vercel, open your project and choose **Environment Variables**.
2. Add one with the name `SETUP_CODE`. As its value, make up a code of at least 8 characters that is not easy to guess. Press **Save**.
3. Under **Deployments**, open the menu of the newest one and press **Redeploy**. When it is ready, load the setup page again.

## Before real use

- **Paid plans.** For the hosting, and check your database plan too.
- **Keep the database for the real site only.** On Vercel, open **Integrations**, press **Manage** beside the database's company (Neon), open your database and choose **Projects**. Your project should be connected for **Production** only; if it is not, connect it again with only that one selected. Otherwise a trial version of the app, which Vercel builds for every other branch on GitHub, can work on the real patients' data.
- **Backups.** The app makes none. Set them up and test a restore.
- **Rules.** Ask your accountant and pharmacist to confirm [what the app assumes](assumptions.md).

Follow [going live](going-live.md). Nothing here is legal or tax advice, and the software comes without any warranty.
