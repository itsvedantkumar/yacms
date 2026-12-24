# Going live

How to move from the demo to real use. Some steps need someone comfortable typing commands; they are marked **(technical)**. Do not enter real patient details until step 10.

1. **Confirm the rules.** Go through [assumptions](assumptions.md) with the clinic, the accountant and the pharmacist.
2. **Check the paid plans** on the vendors' own pages, because prices and terms change:
   - Vercel: may the free plan be used by a business? (The research says it is for non-commercial use only.) Which paid plan and at what price?
   - Database: which plan keeps backups, for how many days, and in which country? Is there a region in India?
   - GitHub and your web address (domain), if you want your own.
3. **Set clinic details in the code (technical).** Edit `clinic.config.ts`: clinic name, pharmacy name, patient ID letters and colours. Put the change through the usual pull request. The names and letters only fill a new, empty database.
4. **Turn off the demo (technical).** In the Vercel project's environment variables, delete `DEMO_BANNER`, `DEMO_PW_OWNER`, `DEMO_PW_FRONTDESK`, `DEMO_PW_PHARMACY` and `DEMO_PW_LAB`. Do this before the next step, or the new database may be filled with demo data.
5. **Create a fresh database (technical).** Do not reuse the demo one. Set its connection address as `DATABASE_URL` (and `DATABASE_URL_UNPOOLED` for the direct address, if given) for Production. Make sure preview builds do not point at this database. On Neon, leave "Neon Auth" and "Data API" off: the app uses neither, and the Data API can open the tables without going through the app's login. Set `APP_URL` to the address staff will use, and `HEALTH_KEY` to a long random text. Then redeploy: the build creates the tables.
6. **Create the owner login (technical)**, on a computer with the project, after `npm ci`. Typing the values at a prompt keeps them out of the command history:

   ```sh
   read -rs DATABASE_URL        # paste the production address, press Enter
   read -rs NEW_USER_PASSWORD   # 10 or more characters, not containing the username
   export DATABASE_URL NEW_USER_PASSWORD
   npm run user:create -- --username owner --name "Full Name" --role owner
   unset DATABASE_URL NEW_USER_PASSWORD
   ```

   If `DATABASE_URL` is empty, the login is created only on that computer. You are asked to change the password at first sign-in.

7. **Fill in Settings**, signed in as the owner: address and phone, registration number, GST numbers (only if registered), drug licence number, receipt footer. Then add doctors with their sittings, fees, follow-up days and shares; the price lists; and staff logins, one per person.
8. **Enter opening stock**, signed in as owner or pharmacy: add each medicine, with its GST rate and Schedule H1 mark, then enter the batches with Add stock.
9. **Set up backups and test one restore.** Turn on the database provider's backups, keep a second copy somewhere else, and restore into a spare database to prove it works. Write down who does this and how often. The app's CSV downloads are reports, not backups.
10. **Try it with made-up entries, then start.** Print a receipt, open a receipt link on a phone, and check that each role sees only its screens. Test bills use up bill numbers and cannot be deleted, so either test before step 5 on the demo, or create the database again (and repeat steps 6 to 8) after testing.

**Who can see the hosting logs.** Vercel's request log keeps web addresses for a short time, and a search sent with Enter from the top bar puts the typed name or number in the address. Give Vercel access only to people who may see patient details.

**Strangers and the database.** The sign-in page and receipt links are public, so someone sending steady traffic could use up a free database's monthly hours and stop the app. For real use, take a database plan without that cut-off, and add a rate limit for `/login` and `/r/` in Vercel's firewall.

## When something breaks

- **A screen says something went wrong.** Before entering it again, look for the bill or payment in the list: it may have been saved. Then try once more.
- **Nobody can open the app.** Check the internet connection, then the Vercel and database providers' status pages. There is no offline mode, so keep a paper bill book and agree how those entries are typed in later.
- **Is the database reachable? (technical)** `curl -H "x-health-key: $HEALTH_KEY" https://<your-address>/api/health` should show `"db":true`.
- **It broke right after an update (technical).** In Vercel, go back to the previous deployment (check Vercel's current instructions). Database changes are written to only add, so the older version should still work.
- **A staff member cannot sign in.** After 5 wrong tries, wait 15 minutes, or the owner resets the password in Settings, Staff.
- **The owner cannot sign in (technical).** Make a second owner login with the command in step 6 and a different username, then reset the first one in the app.
- **Data is wrong or lost.** Stop entering data, note the time, and get help before restoring: restoring an older copy loses everything typed after it.
- **Monitoring.** `.github/workflows/uptime.yml` checks the app and its database every six hours, and GitHub emails the person who last changed that schedule when a check fails. It needs the repository variable `APP_URL`, the repository secret `HEALTH_KEY` and working GitHub Actions. For quicker alerts, add an uptime service on `/api/health`.
