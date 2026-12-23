# Screens

The owner may open everything; the "who" column lists the other roles that may, and "owner" means no other role. Permissions are in `src/auth/permissions.ts`. A signed-out visitor is sent to `/login`; a login with a temporary password is sent to `/change-password`.

Bills by type: front desk may open all four types, pharmacy only pharmacy bills, lab only lab bills.

## Every signed-in user

| Route                  | Who may open it                    | Its one job                                           |
| ---------------------- | ---------------------------------- | ----------------------------------------------------- |
| `/`                    | any signed-in user                 | Home: find a patient and start a job                  |
| `/not-allowed`         | any signed-in user                 | Say that this login may not open a screen             |
| `/change-password`     | any signed-in user                 | Change your own password                              |
| `/bills/[id]`          | by bill type (below)               | One bill: pay, print, share; owner cancels or refunds |
| `/bills/[id]/print`    | by bill type (below)               | Printable bill                                        |
| `/payments/[id]/print` | by bill type; deposits: front desk | Printable receipt or refund voucher                   |
| `/reports/day-end`     | all roles                          | Day’s collection (others see only their own)          |

## Patients

| Route                 | Who may open it | Its one job             |
| --------------------- | --------------- | ----------------------- |
| `/patients`           | all roles       | Find a patient          |
| `/patients/new`       | all roles       | Register a patient      |
| `/patients/[id]`      | all roles       | One patient’s record    |
| `/patients/[id]/edit` | front desk      | Correct patient details |

## Front desk

| Route                      | Who may open it           | Its one job                                           |
| -------------------------- | ------------------------- | ----------------------------------------------------- |
| `/opd`                     | front desk                | OPD by day: doctors, tokens, unpaid fees, doctor away |
| `/opd/new`                 | front desk                | Book a visit and collect the fee                      |
| `/opd/bill/new`            | front desk                | Bill OPD services without a visit                     |
| `/opd/[id]/move`           | front desk                | Move a visit to another sitting of the same doctor    |
| `/opd/sittings/[id]/print` | front desk                | Printable token list of a sitting                     |
| `/ipd`                     | front desk, pharmacy, lab | List admitted patients                                |
| `/ipd/new`                 | front desk                | Admit a patient                                       |
| `/ipd/[id]`                | front desk                | One stay: charges, deposits, account bills            |
| `/ipd/[id]/interim`        | front desk                | Printable running bill                                |
| `/ipd/[id]/discharge`      | front desk                | Discharge and make the final bill                     |
| `/dues`                    | front desk                | Bills with a balance                                  |
| `/statement/[patientId]`   | front desk                | Everything one patient was billed and paid            |

## Pharmacy

| Route                      | Who may open it      | Its one job                           |
| -------------------------- | -------------------- | ------------------------------------- |
| `/pharmacy`                | pharmacy             | Low and expiring stock                |
| `/pharmacy/sale/new`       | pharmacy             | Sell medicines                        |
| `/pharmacy/stock-in`       | pharmacy             | Enter a delivery                      |
| `/pharmacy/bills`          | front desk, pharmacy | Find pharmacy bills                   |
| `/pharmacy/medicines`      | pharmacy             | Medicines and stock                   |
| `/pharmacy/medicines/[id]` | pharmacy             | One medicine: batches and corrections |
| `/pharmacy/h1-register`    | pharmacy             | Schedule H1 sales                     |

## Lab

| Route           | Who may open it | Its one job                 |
| --------------- | --------------- | --------------------------- |
| `/lab`          | lab             | Samples and reports waiting |
| `/lab/bill/new` | lab             | Make a lab bill             |
| `/lab/bills`    | front desk, lab | Find lab bills              |

## Owner only

| Route                    | Who may open it | Its one job                           |
| ------------------------ | --------------- | ------------------------------------- |
| `/reports`               | owner           | Reports index                         |
| `/reports/doctors`       | owner           | Collection by doctor, with shares     |
| `/reports/audit`         | owner           | Log of sensitive actions              |
| `/settings/clinic`       | owner           | Clinic details and GST numbers        |
| `/settings/doctors`      | owner           | Doctors                               |
| `/settings/doctors/[id]` | owner           | One doctor’s fees, share and sittings |
| `/settings/services`     | owner           | Price lists                           |
| `/settings/staff`        | owner           | Staff logins                          |

## Without signing in

| Route         | Who may open it                   | Its one job                      |
| ------------- | --------------------------------- | -------------------------------- |
| `/login`      | anyone                            | Sign in                          |
| `/r/[token]`  | anyone with the link, for 30 days | Show one shared bill             |
| `/robots.txt` | anyone                            | Tell search engines not to index |

## Addresses used by the app (not screens)

| Route                         | Who may open it                           | Its one job                  |
| ----------------------------- | ----------------------------------------- | ---------------------------- |
| `/api/health`                 | anyone; database check needs `HEALTH_KEY` | Say the app is up            |
| `/api/patients/search`        | all roles                                 | Patient search as you type   |
| `/api/medicines/search`       | pharmacy                                  | Medicine search for a sale   |
| `/api/medicines/for-delivery` | pharmacy                                  | Medicine search for stock-in |
| `/reports/day-end/csv`        | all roles (others get only their own)     | Download day-end             |
| `/reports/doctors/csv`        | owner                                     | Download doctor collection   |
| `/reports/dues/csv`           | front desk                                | Download pending payments    |
