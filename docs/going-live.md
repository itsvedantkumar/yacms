# Going live

How to move from trying the app to real use. Some steps need someone comfortable typing commands; they are marked **(technical)**. Do not enter real patient details until step 10.

1. **Confirm the rules.** Go through [assumptions](assumptions.md) with the clinic, the accountant and the pharmacist.
2. **Check the paid plans** on the vendors' own pages, because prices and terms change:
   - Vercel: may the free plan be used by a business? (The research says it is for non-commercial use only.) Which paid plan and at what price?
   - Database: which plan keeps backups, for how many days, and in which country? Is there a region in India?
   - GitHub and your web address (domain), if you want your own.
3. **Choose the colours, if you want your own (technical).** Edit `clinic.config.ts` and put the change through the usual pull request. Names, patient ID letters and price lists need no code: you set them in the browser.
4. **Turn off any demo (technical).** In the Vercel project's environment variables, delete `DEMO_PUBLIC`, `DEMO_BANNER`, `DEMO_PW_OWNER`, `DEMO_PW_FRONTDESK`, `DEMO_PW_PHARMACY`, `DEMO_PW_LAB` and `DEMO_PW_DOCTOR`, if they are there. Do this before the next step, or the new database may be filled with demo data.
5. **Start with a clean database (technical).** If the one you have holds demo or made-up entries, create a new one; do not reuse it. Set its connection address as `DATABASE_URL` (and `DATABASE_URL_UNPOOLED` for the direct address, if given) for Production. Make sure preview builds do not point at this database. On Neon, leave "Neon Auth" and "Data API" off: the app uses neither, and the Data API can open the tables without going through the app's login. Set `HEALTH_KEY` to a long random text, and `APP_URL` if staff will use your own domain. Check that `SETUP_CODE` is set if nobody has set up this database yet. Then redeploy: the build creates the tables.
6. **Make the owner login.** Open the site in the browser. A new database opens on the setup page: type the setup code, name the clinic, choose the patient ID letters and make your login. After that you may delete `SETUP_CODE`.
7. **Fill in Settings**, signed in as the owner: check the clinic and pharmacy names and patient ID letters, and add address and phone, registration number, GST numbers (only if registered), drug licence number, receipt footer, the Google review link (without it nobody is asked for a review) and, if you want, your own message and discharge summary texts. Then add doctors with their qualification, registration number, sittings, fees, follow-up days and shares (the first two print under a signature); the price lists; and staff logins, one per person. A doctor's login has the role Doctor and names which doctor it is. If an owner is also a doctor here, set "Signs discharge summaries as" on that login. After adding a login, copy the steps shown and pass them on: they are shown only once. Under "Bills and payments" decide whether staff make bills or only the owner does, and tell them before you change it.
8. **Enter opening stock**, signed in as owner or pharmacy: add each medicine, with its GST rate and Schedule H1 mark and its first batch (with manufacturing date and expiry), then enter further batches with Add stock.
9. **Set up backups and test one restore.** Turn on the database provider's backups, keep a second copy somewhere else, and restore into a spare database to prove it works. Write down who does this and how often. The app's CSV downloads are reports, not backups. Photos of bills and prescriptions are in the `photos` table, so every full dump holds them and grows with them, up to `PHOTO_STORAGE_MB` (400 MB when unset). Check that your database plan has that room. If you dump often, leave the rows of that table out (`--exclude-table-data=public.photos`) and copy each photo once.
10. **Try it with made-up entries, then start.** Print a receipt and, if you admit patients, a quarter-sheet bill on the cut paper you will use, open a receipt link on a phone, and check that each role sees only its screens. Test bills use up bill numbers and cannot be deleted, so either test on the demo, or create the database again after testing (and repeat steps 5 to 8).

**Who can see the hosting logs.** Vercel's request log keeps web addresses for a short time, and a search sent with Enter from the top bar puts the typed name or number in the address. Give Vercel access only to people who may see patient details.

**Strangers and the database.** The sign-in page and receipt links are public, so someone sending steady traffic could use up a free database's monthly hours and stop the app. For real use, take a database plan without that cut-off, and add a rate limit for `/login` and `/r/` in Vercel's firewall.

## When something breaks

- **A screen says something went wrong.** Before entering it again, look for the bill or payment in the list: it may have been saved. Then try once more.
- **Nobody can open the app.** Check the internet connection, then the Vercel and database providers' status pages. There is no offline mode, so keep a paper bill book and agree how those entries are typed in later.
- **Is the database reachable? (technical)** `curl -H "x-health-key: $HEALTH_KEY" https://<your-address>/api/health` should show `"db":true`.
- **It broke right after an update (technical).** In Vercel, go back to the previous deployment (check Vercel's current instructions). Database changes are written to only add, so the older version should still work.
- **A staff member cannot sign in.** After 5 wrong tries, wait 15 minutes, or the owner resets the password in Settings, Staff.
- **The owner cannot sign in (technical).** If another owner can sign in, they reset the password in Settings, Staff. If not, make a second owner login from a computer with the project, after `npm ci`. Typing the values at a prompt keeps them out of the command history:

  ```sh
  read -rs DATABASE_URL        # paste the production address, press Enter
  read -rs NEW_USER_PASSWORD   # 10 or more characters, not containing the username
  export DATABASE_URL NEW_USER_PASSWORD
  npm run user:create -- --username owner2 --name "Full Name" --role owner
  unset DATABASE_URL NEW_USER_PASSWORD
  ```

  If `DATABASE_URL` is empty, the login is created only on that computer. You are asked to change the password at first sign-in. Then reset the first owner's password in the app.

- **Data is wrong or lost.** Stop entering data, note the time, and get help before restoring: restoring an older copy loses everything typed after it.
- **Monitoring.** `.github/workflows/uptime.yml` checks the app and its database every six hours, and GitHub emails the person who last changed that schedule when a check fails. It needs the repository variable `APP_URL`, the repository secret `HEALTH_KEY` and working GitHub Actions. For quicker alerts, add an uptime service on `/api/health`.
